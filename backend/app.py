import mimetypes
import os
import re
import shutil
import subprocess
import threading
import time
import uuid
from urllib.parse import quote, urlparse

import yt_dlp
from flask import Flask, Response, jsonify, request
from flask_cors import CORS
from yt_dlp.postprocessor import PostProcessor
from yt_dlp.utils import download_range_func

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
OUTPUT_DIR = os.path.join(BASE_DIR, "downloads")
os.makedirs(OUTPUT_DIR, exist_ok=True)

# Prefer the ffmpeg shipped next to this file, fall back to one on PATH.
_LOCAL_FFMPEG = os.path.join(BASE_DIR, "ffmpeg.exe" if os.name == "nt" else "ffmpeg")
FFMPEG_LOCATION = _LOCAL_FFMPEG if os.path.isfile(_LOCAL_FFMPEG) else None
if FFMPEG_LOCATION:
    # Some yt-dlp checks (e.g. partial/clip downloads) ignore the ffmpeg_location
    # option and only search PATH, so expose the bundled binary there too.
    os.environ["PATH"] = BASE_DIR + os.pathsep + os.environ.get("PATH", "")
HAS_FFMPEG = bool(FFMPEG_LOCATION or shutil.which("ffmpeg"))
FFMPEG_BIN = FFMPEG_LOCATION or shutil.which("ffmpeg")

# Output containers a video can be converted to. "original" keeps what YouTube serves
# (usually WebM/MKV with VP9/AV1 video and Opus audio).
CONTAINERS = ("mp4", "mov", "original")

# Finished files are deleted from the server once the browser has saved them.
# Files nobody saves are deleted after this many minutes.
KEEP_UNSAVED_MINUTES = float(os.environ.get("KEEP_UNSAVED_MINUTES", "60"))
# The server only knows it *sent* every byte, not that the browser kept the
# file (the user may cancel a "Save as" dialog), so saved files stay a short
# while longer and can be saved again.
KEEP_AFTER_SAVE_SECONDS = float(os.environ.get("KEEP_AFTER_SAVE_SECONDS", "120"))

ALLOWED_ORIGINS = os.environ.get(
    "CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000"
).split(",")

app = Flask(__name__)
CORS(app, resources={r"/*": {"origins": ALLOWED_ORIGINS}})

download_tasks = {}
tasks_lock = threading.Lock()

ACTIVE_STATUSES = ("Pending", "Downloading", "Processing")
PUBLIC_FIELDS = (
    "url", "startTime", "endTime", "quality", "qualityLabel", "container", "videoCodec",
    "status", "progress", "stage", "speed", "eta", "totalBytes", "fileSize",
    "title", "error", "filename", "saved", "serverRemoved",
)
ANSI_RE = re.compile(r"\x1B\[[0-?]*[ -/]*[@-~]")


# --------------------------------------------------------------------------- helpers

def task_dir(task_id):
    return os.path.join(OUTPUT_DIR, task_id)


def base_ydl_opts():
    opts = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "noprogress": True,
    }
    if FFMPEG_LOCATION:
        opts["ffmpeg_location"] = FFMPEG_LOCATION
    return opts


def clean_error(message):
    message = ANSI_RE.sub("", str(message)).strip()
    return re.sub(r"^ERROR:\s*", "", message) or "Unknown error"


def is_valid_url(url):
    try:
        parsed = urlparse(url)
    except ValueError:
        return False
    return parsed.scheme in ("http", "https") and bool(parsed.netloc)


def parse_time(value):
    """Parse 'SS', 'MM:SS' or 'HH:MM:SS' (seconds may be fractional) to seconds."""
    if value is None:
        return None
    value = str(value).strip()
    if not value:
        return None
    parts = value.split(":")
    if len(parts) > 3:
        raise ValueError(f"Invalid time '{value}'. Use HH:MM:SS, MM:SS or seconds.")
    try:
        numbers = [float(p) for p in parts]
    except ValueError:
        raise ValueError(f"Invalid time '{value}'. Use HH:MM:SS, MM:SS or seconds.")
    if any(n < 0 for n in numbers) or any(n >= 60 for n in numbers[1:]):
        raise ValueError(f"Invalid time '{value}'. Minutes and seconds must be 0-59.")
    seconds = 0.0
    for n in numbers:
        seconds = seconds * 60 + n
    return seconds


def format_seconds(seconds):
    seconds = int(seconds)
    return f"{seconds // 3600:02d}:{seconds % 3600 // 60:02d}:{seconds % 60:02d}"


def extract_info(url):
    with yt_dlp.YoutubeDL(base_ydl_opts()) as ydl:
        info = ydl.extract_info(url, download=False)
    if info.get("_type") == "playlist":
        raise ValueError("This is a playlist link. Paste the link of a single video.")
    return info


def update_task(task_id, **fields):
    with tasks_lock:
        task = download_tasks.get(task_id)
        if task is not None:
            task.update(fields)


def public_task(task):
    return {key: task.get(key) for key in PUBLIC_FIELDS}


# --------------------------------------------------------------------------- quality analysis

CODEC_NAMES = (("av01", "AV1"), ("vp09", "VP9"), ("vp9", "VP9"), ("avc1", "H.264"),
               ("h264", "H.264"), ("hev1", "H.265"), ("hvc1", "H.265"))


def codec_name(vcodec):
    vcodec = (vcodec or "").lower()
    for prefix, name in CODEC_NAMES:
        if vcodec.startswith(prefix):
            return name
    return vcodec.split(".")[0].upper() or "?"


def resolution_label(fmt):
    """Label by the short side so vertical videos (Shorts) read as 1080p, not 1920p."""
    height, width = fmt.get("height") or 0, fmt.get("width") or 0
    short_side = min(height, width) if width else height
    names = {4320: "8K", 2160: "4K", 1440: "2K"}
    return f"{short_side}p" + (f" ({names[short_side]})" if short_side in names else "")


def estimate_size(fmt, duration):
    size = fmt.get("filesize") or fmt.get("filesize_approx")
    if not size and fmt.get("tbr") and duration:
        size = fmt["tbr"] * 1000 / 8 * duration
    return int(size) if size else None


def has_video(fmt):
    return fmt.get("vcodec") not in (None, "none") and bool(fmt.get("height"))


def has_audio(fmt):
    return fmt.get("acodec") not in (None, "none")


def format_rank(fmt):
    return (fmt.get("height") or 0, fmt.get("fps") or 0,
            fmt.get("dynamic_range") not in (None, "SDR"), fmt.get("tbr") or 0)


def build_quality_options(info):
    formats = info.get("formats") or []
    duration = info.get("duration")
    video_formats = [f for f in formats if has_video(f)]
    audio_only = [f for f in formats if has_audio(f) and not has_video(f)]
    best_audio = max(audio_only, key=lambda f: f.get("abr") or f.get("tbr") or 0, default=None)
    audio_size = estimate_size(best_audio, duration) if best_audio else 0

    def video_option(option_id, label, fmt, selector, extra=None):
        size = estimate_size(fmt, duration)
        if size and not has_audio(fmt):
            size += audio_size or 0
        fps = int(fmt.get("fps") or 0)
        hdr = fmt.get("dynamic_range") not in (None, "SDR")
        option = {
            "id": option_id,
            "label": label,
            "kind": "video",
            "height": fmt.get("height"),
            "resolution": resolution_label(fmt),
            "fps": fps or None,
            "hdr": hdr,
            "codec": codec_name(fmt.get("vcodec")),
            "estimatedSize": size,
            "format": selector,
            "needsFfmpeg": not has_audio(fmt),
        }
        option.update(extra or {})
        return option

    options = []
    best_video = max(video_formats, key=format_rank, default=None)

    if best_video:
        details = resolution_label(best_video)
        if best_video.get("fps") and best_video["fps"] > 30:
            details += f" {int(best_video['fps'])}fps"
        if best_video.get("dynamic_range") not in (None, "SDR"):
            details += " HDR"
        options.append(video_option("best", f"Best available - {details}", best_video,
                                    "bv*+ba/b", {"recommended": True}))

        # Best SDR variant when the top format is HDR (HDR looks washed out on SDR screens).
        if options[0]["hdr"]:
            sdr = [f for f in video_formats if f.get("dynamic_range") in (None, "SDR")]
            best_sdr = max(sdr, key=format_rank, default=None)
            if best_sdr:
                options.append(video_option(
                    "best-sdr", f"Best SDR - {resolution_label(best_sdr)}", best_sdr,
                    "bv*[dynamic_range=SDR]+ba/b[dynamic_range=SDR]/bv*+ba/b"))

        # One option per distinct resolution, best variant of each.
        by_height = {}
        for f in video_formats:
            h = f["height"]
            if h not in by_height or format_rank(f) > format_rank(by_height[h]):
                by_height[h] = f
        for h in sorted(by_height, reverse=True):
            fmt = by_height[h]
            label = resolution_label(fmt)
            if fmt.get("fps") and fmt["fps"] > 30:
                label += f" {int(fmt['fps'])}fps"
            options.append(video_option(
                f"h{h}", label, fmt,
                f"bv*[height={h}]+ba/b[height={h}]/bv*[height<={h}]+ba/b[height<={h}]"))

        # Most compatible: H.264 + AAC in MP4 plays everywhere (TVs, phones, editors).
        avc = [f for f in video_formats if codec_name(f.get("vcodec")) == "H.264"]
        best_avc = max(avc, key=format_rank, default=None)
        if best_avc:
            options.append(video_option(
                "compat", f"Most compatible MP4 (H.264) - {resolution_label(best_avc)}", best_avc,
                "bv*[vcodec^=avc1]+ba[ext=m4a]/b[vcodec^=avc1]/b[ext=mp4]/b",
                {"mergeFormat": "mp4"}))

    if best_audio or formats:
        audio_meta = {
            "kind": "audio", "estimatedSize": audio_size or None, "needsFfmpeg": True,
            "abr": (int(best_audio.get("abr") or 0) or None) if best_audio else None,
        }
        options.append({"id": "audio-m4a", "label": "Audio only - M4A (best quality)",
                        "format": "ba[ext=m4a]/ba/b", "audioCodec": "m4a", **audio_meta})
        options.append({"id": "audio-mp3", "label": "Audio only - MP3",
                        "format": "ba/b", "audioCodec": "mp3", **audio_meta})

    for option in options:
        option["available"] = HAS_FFMPEG or not option["needsFfmpeg"]
    return options


def build_suggestions(info, options):
    suggestions = []
    by_id = {o["id"]: o for o in options}
    best = by_id.get("best")
    duration = info.get("duration") or 0

    if not best:
        suggestions.append("No video streams were found, so audio-only download is recommended.")
        return suggestions

    suggestions.append(
        f"Highest quality available is {best['resolution']}"
        f"{' ' + str(best['fps']) + 'fps' if best['fps'] and best['fps'] > 30 else ''}"
        f"{' HDR' if best['hdr'] else ''} ({best['codec']}).")

    if best["codec"] in ("AV1", "VP9") and "compat" in by_id:
        suggestions.append(
            f"The best stream uses {best['codec']}, which some older TVs, phones and editors "
            f"can't play. Choose 'Most compatible MP4' ({by_id['compat']['resolution']}) "
            f"if you have playback problems.")
    if best["hdr"] and "best-sdr" in by_id:
        suggestions.append("This video is HDR. On a normal (SDR) screen HDR can look washed out, "
                           "so pick 'Best SDR' for regular displays.")
    if best.get("estimatedSize") and best["estimatedSize"] > 1024 ** 3:
        smaller = next((o for o in options if o["id"].startswith("h")
                        and (o.get("height") or 0) <= 1080), None)
        hint = f" {smaller['resolution']} is usually a good balance." if smaller else ""
        suggestions.append(f"The best quality is large (about {best['estimatedSize'] / 1024 ** 3:.1f} GB)."
                           f"{hint} You can also download just a clip with start/end times.")
    if duration > 20 * 60:
        suggestions.append("This is a long video. Use start/end times to download only the part you need.")
    if info.get("is_live"):
        suggestions.append("This is a live stream. It will record until the stream ends.")
    if not HAS_FFMPEG:
        suggestions.append("ffmpeg was not found, so only single-file formats are available "
                           "(usually 360p/720p). Install ffmpeg to unlock the best quality.")
    return suggestions


# --------------------------------------------------------------------------- download worker

class StreamPlanner(PostProcessor):
    """Runs before download and records each stream's expected size so the
    progress bar can show overall progress across video + audio streams."""

    def __init__(self, task_id):
        super().__init__(None)
        self.task_id = task_id

    def run(self, info):
        streams = info.get("requested_formats") or [info]
        duration = info.get("duration")
        weights = [estimate_size(f, duration) or 0 for f in streams]
        if not all(weights):
            weights = [1] * len(streams)
        with tasks_lock:
            task = download_tasks[self.task_id]
            task["_weights"] = weights
            task["_finished_streams"] = 0
        return [], info


def make_progress_hook(task_id):
    def hook(d):
        with tasks_lock:
            task = download_tasks.get(task_id)
            if task is None:
                return
            weights = task.get("_weights") or [1]
            index = min(task.get("_finished_streams", 0), len(weights) - 1)
            done_weight = sum(weights[:index])
            if d["status"] == "downloading":
                total = d.get("total_bytes") or d.get("total_bytes_estimate")
                downloaded = d.get("downloaded_bytes") or 0
                task["status"] = "Downloading"
                task["speed"] = d.get("speed")
                task["eta"] = d.get("eta")
                if total:
                    # Expected size of all streams together. Weights are byte estimates
                    # unless StreamPlanner fell back to equal weights of 1.
                    planned = sum(weights)
                    task["totalBytes"] = int(planned if planned > len(weights) else total)
                    fraction = min(downloaded / total, 1.0)
                    overall = (done_weight + weights[index] * fraction) / sum(weights) * 100
                    # Never move backwards (estimates can shrink mid-download).
                    task["progress"] = round(max(task.get("progress") or 0, min(overall, 99.0)), 1)
            elif d["status"] == "finished":
                task["speed"] = task["eta"] = None
                task["_finished_streams"] = task.get("_finished_streams", 0) + 1
                if task.get("progress") is not None:
                    overall = sum(weights[:index + 1]) / sum(weights) * 100
                    task["progress"] = round(min(overall, 99.0), 1)
    return hook


def make_postprocessor_hook(task_id):
    def hook(d):
        if d["status"] == "started" and d.get("postprocessor") not in ("MoveFiles", "StreamPlanner", None):
            update_task(task_id, status="Processing")
        elif d["status"] == "finished":
            path = (d.get("info_dict") or {}).get("filepath")
            if path:
                update_task(task_id, _final_path=path)
    return hook


def build_download_opts(task_id, task):
    option = task["_option"]
    suffix = option["id"] if option["id"] != "best" else "best"
    if task["_clip"]:
        start, end = task["_clip"]
        suffix += f" clip {format_seconds(start).replace(':', '-')}_{format_seconds(end).replace(':', '-')}"

    opts = base_ydl_opts()
    opts.update({
        "format": option["format"],
        # Each download gets its own folder, so two downloads never share (or
        # delete) the same file, and cleanup is just removing the folder.
        "outtmpl": os.path.join(task_dir(task_id), f"%(title).150B [%(id)s] [{suffix}].%(ext)s"),
        "windowsfilenames": True,
        "continuedl": True,
        "progress_hooks": [make_progress_hook(task_id)],
        "postprocessor_hooks": [make_postprocessor_hook(task_id)],
    })
    if option.get("mergeFormat"):
        opts["merge_output_format"] = option["mergeFormat"]
    if option.get("audioCodec"):
        opts["postprocessors"] = [{
            "key": "FFmpegExtractAudio",
            "preferredcodec": option["audioCodec"],
            "preferredquality": "0",
        }]
    if task["_clip"]:
        opts["download_ranges"] = download_range_func(None, [task["_clip"]])
        opts["force_keyframes_at_cuts"] = True
    return opts


def probe_streams(path, fallback):
    """Read the real codecs of a file from `ffmpeg -i` (no ffprobe is bundled).

    Returns a dict shaped like yt-dlp's info (vcodec, acodec, dynamic_range);
    anything that can't be read falls back to yt-dlp's own metadata.
    """
    result = dict(vcodec=fallback.get("vcodec"), acodec=fallback.get("acodec"),
                  dynamic_range=fallback.get("dynamic_range"))
    try:
        out = subprocess.run([FFMPEG_BIN, "-hide_banner", "-nostdin", "-i", path],
                             capture_output=True, text=True, encoding="utf-8", errors="replace",
                             timeout=60, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stderr
    except (OSError, subprocess.SubprocessError):
        return result
    video = re.search(r"Stream #\S+.*?: Video: (\w+)(.*)", out)
    audio = re.search(r"Stream #\S+.*?: Audio: (\w+)", out)
    if video:
        result["vcodec"] = video.group(1)
        details = video.group(2)
        result["dynamic_range"] = ("HLG" if "arib-std-b67" in details
                                   else "HDR10" if "smpte2084" in details else "SDR")
    if audio:
        result["acodec"] = audio.group(1)
    elif video:
        result["acodec"] = "none"
    return result


VIDEO_CODECS = ("auto", "h264", "h265")


def conversion_args(info, container, codec="auto"):
    """Pick ffmpeg codec arguments for MP4/MOV output.

    codec "auto": H.264/H.265 video is copied untouched (fast, lossless) and
    anything else (VP9, AV1...) is re-encoded: HDR to 10-bit H.265 so the HDR
    survives, SDR to H.264, the most widely supported codec.
    codec "h264"/"h265": the output uses that codec, copying when the source
    already does. AAC audio is copied; other audio (Opus...) becomes AAC.
    """
    vcodec = (info.get("vcodec") or "").lower()
    acodec = (info.get("acodec") or "").lower()
    dynamic_range = info.get("dynamic_range") or "SDR"
    hdr = dynamic_range != "SDR"
    source = ("h264" if vcodec.startswith(("avc1", "h264"))
              else "h265" if vcodec.startswith(("hev1", "hvc1", "h265", "hevc")) else None)
    target = source if codec == "auto" and source else (
        codec if codec != "auto" else ("h265" if hdr else "h264"))

    args, reencode = [], False
    if source == target:
        args += ["-c:v", "copy"] + (["-tag:v", "hvc1"] if target == "h265" else [])
    elif target == "h265":
        args += ["-c:v", "libx265", "-preset", "fast", "-crf", "20" if hdr else "22",
                 "-tag:v", "hvc1", "-x265-params", "log-level=error"]
        if hdr:
            trc = "arib-std-b67" if dynamic_range == "HLG" else "smpte2084"
            args += ["-pix_fmt", "yuv420p10le", "-color_primaries", "bt2020",
                     "-color_trc", trc, "-colorspace", "bt2020nc"]
        else:
            args += ["-pix_fmt", "yuv420p"]
        reencode = True
    else:
        args += ["-c:v", "libx264", "-preset", "fast", "-crf", "18", "-pix_fmt", "yuv420p"]
        reencode = True

    audio_ok = acodec.startswith(("mp4a", "aac")) or acodec in ("", "none")
    args += ["-c:a", "copy"] if audio_ok else ["-c:a", "aac", "-b:a", "192k"]
    # Nothing to change at all: H.264 + AAC already (HEVC gets retagged, so it counts as a change).
    untouched = source == target == "h264" and audio_ok

    args += ["-f", "mov" if container == "mov" else "mp4", "-movflags", "+faststart"]
    return args, reencode, untouched


def convert_video(task_id, source, info, container, duration, codec="auto"):
    """Convert/remux the downloaded file to MP4 or MOV; returns the new path."""
    base, ext = os.path.splitext(source)
    target = f"{base}.{container}"
    codec_args, reencode, untouched = conversion_args(probe_streams(source, info), container, codec)
    if ext.lower() == f".{container}" and untouched:
        return source  # Already the right container with compatible codecs.

    temp = f"{base}.converting.{container}"
    stage = f"Converting to {container.upper()}" if reencode else f"Packaging as {container.upper()}"
    update_task(task_id, status="Processing", stage=stage, progress=0 if duration else None)

    cmd = [FFMPEG_BIN, "-hide_banner", "-nostdin", "-y", "-loglevel", "error",
           "-i", source, "-map", "0:v:0?", "-map", "0:a:0?", *codec_args,
           "-progress", "pipe:1", "-nostats", temp]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            text=True, encoding="utf-8", errors="replace",
                            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    stderr_lines = []
    reader = threading.Thread(target=lambda: stderr_lines.extend(proc.stderr), daemon=True)
    reader.start()
    for line in proc.stdout:
        key, _, value = line.strip().partition("=")
        if key == "out_time_us" and duration and value.isdigit():
            percent = min(int(value) / 1_000_000 / duration * 100, 99.0)
            update_task(task_id, progress=round(percent, 1))
    proc.wait()
    reader.join(timeout=5)

    if proc.returncode != 0 or not os.path.isfile(temp):
        if os.path.exists(temp):
            os.remove(temp)
        detail = "".join(stderr_lines).strip().splitlines()
        raise RuntimeError(f"Converting to {container.upper()} failed"
                           + (f": {detail[-1]}" if detail else "."))

    os.replace(temp, target)
    if os.path.abspath(target) != os.path.abspath(source):
        os.remove(source)
    return target


def download_video(task_id):
    with tasks_lock:
        task = dict(download_tasks[task_id])
    print(f"Starting download for Task ID: {task_id}, URL: {task['url']}")
    # Clip downloads go through ffmpeg, which doesn't report byte progress.
    update_task(task_id, status="Downloading", progress=None if task["_clip"] else 0,
                stage="", error="", speed=None, eta=None, fileSize=None, _final_path=None,
                _finished_streams=0, _weights=None)

    try:
        with yt_dlp.YoutubeDL(build_download_opts(task_id, task)) as ydl:
            ydl.add_post_processor(StreamPlanner(task_id), when="before_dl")
            info = ydl.extract_info(task["url"], download=True)

        with tasks_lock:
            final_path = download_tasks[task_id].get("_final_path")
        if not final_path:
            requested = info.get("requested_downloads") or [{}]
            final_path = requested[-1].get("filepath") or info.get("filepath")
        if not final_path or not os.path.isfile(final_path):
            raise RuntimeError("Download finished but the output file could not be found.")

        container = task.get("container") or "original"
        if task["_option"]["kind"] == "video" and container != "original":
            clip = task["_clip"]
            duration = (clip[1] - clip[0]) if clip else info.get("duration")
            final_path = convert_video(task_id, final_path, info, container, duration,
                                       task.get("videoCodec") or "auto")

        update_task(task_id, status="Completed", progress=100, stage="", speed=None, eta=None,
                    fileSize=os.path.getsize(final_path), file_path=final_path,
                    saved=False, serverRemoved=None, _completed_at=time.time(),
                    filename=os.path.basename(final_path))
        print(f"Download completed for Task ID: {task_id}: {final_path}")
    except Exception as e:
        update_task(task_id, status="Failed", error=clean_error(e), speed=None, eta=None,
                    _completed_at=time.time())
        print(f"Download failed for Task ID: {task_id}: {e}")


# --------------------------------------------------------------------------- routes

def read_json():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


@app.route("/health", methods=["GET"])
def health():
    return jsonify({"ok": True, "ffmpeg": HAS_FFMPEG}), 200


@app.route("/info", methods=["POST"])
def get_info():
    url = str(read_json().get("url") or "").strip()
    if not is_valid_url(url):
        return jsonify({"error": "Please enter a valid http(s) video URL."}), 400
    try:
        info = extract_info(url)
    except Exception as e:
        return jsonify({"error": f"Could not read this video: {clean_error(e)}"}), 400

    options = build_quality_options(info)
    if not options:
        return jsonify({"error": "No downloadable formats were found for this link."}), 400
    public_options = [{k: v for k, v in o.items() if k != "format"} for o in options]
    return jsonify({
        "title": info.get("title") or "video",
        "uploader": info.get("uploader"),
        "duration": info.get("duration"),
        "thumbnail": info.get("thumbnail"),
        "isLive": bool(info.get("is_live")),
        "ffmpeg": HAS_FFMPEG,
        "options": public_options,
        "recommended": next((o["id"] for o in options if o.get("recommended")), options[0]["id"]),
        "suggestions": build_suggestions(info, options),
    }), 200


@app.route("/download", methods=["POST"])
def start_download():
    data = read_json()
    url = str(data.get("url") or "").strip()
    if not is_valid_url(url):
        return jsonify({"error": "Please enter a valid http(s) video URL."}), 400

    try:
        start = parse_time(data.get("startTime"))
        end = parse_time(data.get("endTime"))
    except ValueError as e:
        return jsonify({"error": str(e)}), 400

    try:
        info = extract_info(url)
    except Exception as e:
        return jsonify({"error": f"Failed to read video: {clean_error(e)}"}), 400

    options = {o["id"]: o for o in build_quality_options(info)}
    quality = str(data.get("quality") or "best")
    option = options.get(quality)
    if option is None:
        return jsonify({"error": f"Quality '{quality}' is not available for this video."}), 400
    if not option["available"]:
        return jsonify({"error": "This quality needs ffmpeg, which is not installed."}), 400

    container = str(data.get("container") or "mp4").lower()
    if container not in CONTAINERS:
        return jsonify({"error": f"Output format must be one of: {', '.join(CONTAINERS)}."}), 400
    video_codec = str(data.get("videoCodec") or "auto").lower()
    if video_codec not in VIDEO_CODECS:
        return jsonify({"error": f"Video codec must be one of: {', '.join(VIDEO_CODECS)}."}), 400
    if option["kind"] != "video":
        container = "original"  # Audio options already pick their own format (M4A/MP3).
    elif container != "original" and not HAS_FFMPEG:
        return jsonify({"error": f"Converting to {container.upper()} needs ffmpeg, which is not installed."}), 400
    if container == "original":
        video_codec = "auto"  # No conversion, so the source codec is kept.
    elif video_codec == "h264" and option.get("hdr"):
        return jsonify({"error": "H.264 can't keep HDR. Choose H.265, or pick an SDR quality."}), 400

    clip = None
    duration = info.get("duration")
    if start is not None or end is not None:
        if not HAS_FFMPEG:
            return jsonify({"error": "Clipping needs ffmpeg, which is not installed."}), 400
        start = start or 0.0
        if end is None:
            if not duration:
                return jsonify({"error": "End time is required for this video."}), 400
            end = float(duration)
        if end <= start:
            return jsonify({"error": "End time must be after start time."}), 400
        if duration and start >= duration:
            return jsonify({"error": f"Start time is beyond the video length ({format_seconds(duration)})."}), 400
        if duration:
            end = min(end, float(duration))
        clip = (start, end)

    title = info.get("title") or "video"
    dedupe_key = (info.get("extractor_key"), info.get("id"), quality, clip, container, video_codec)
    with tasks_lock:
        for existing_id, existing in download_tasks.items():
            if existing["_key"] == dedupe_key and existing["status"] in ACTIVE_STATUSES:
                return jsonify({"error": "This video is already downloading with the same settings.",
                                "taskId": existing_id}), 409

        task_id = str(uuid.uuid4())
        download_tasks[task_id] = {
            "url": url,
            "startTime": format_seconds(clip[0]) if clip else "",
            "endTime": format_seconds(clip[1]) if clip else "",
            "quality": quality,
            "qualityLabel": option["label"],
            "container": container,
            "videoCodec": video_codec,
            "status": "Pending",
            "progress": 0,
            "stage": "",
            "speed": None,
            "eta": None,
            "totalBytes": None,
            "fileSize": None,
            "title": title,
            "error": "",
            "filename": None,
            "_option": option,
            "_clip": clip,
            "_key": dedupe_key,
        }

    threading.Thread(target=download_video, args=(task_id,), daemon=True).start()
    return jsonify({"message": "Download initiated", "taskId": task_id, "title": title,
                    "qualityLabel": option["label"], "container": container,
                    "videoCodec": video_codec}), 202


@app.route("/retry/<string:task_id>", methods=["POST"])
def retry_download(task_id):
    with tasks_lock:
        task = download_tasks.get(task_id)
        if not task:
            return jsonify({"error": "Task not found"}), 404
        if task["status"] != "Failed":
            return jsonify({"error": "Can only retry failed downloads"}), 400
        task.update(status="Pending", progress=None if task["_clip"] else 0, error="")
        title = task["title"]

    threading.Thread(target=download_video, args=(task_id,), daemon=True).start()
    return jsonify({"message": "Retry initiated", "taskId": task_id, "title": title}), 202


@app.route("/status/<string:task_id>", methods=["GET"])
def get_download_status(task_id):
    with tasks_lock:
        task = download_tasks.get(task_id)
        if not task:
            return jsonify({"error": "Task not found"}), 404
        return jsonify(public_task(task)), 200


def remove_server_copy(task_id, reason):
    """Delete a download's folder from the server.

    reason: "saved" (the browser received the whole file), "expired" (never
    saved in time), "discarded" (removed from the queue in the app) or
    "failed" (leftover partial files of a failed download).
    """
    with tasks_lock:
        task = download_tasks.get(task_id)
        if not task or task.get("serverRemoved"):
            return
        task["serverRemoved"] = reason
        if reason == "saved":
            task["saved"] = True
    folder = task_dir(task_id)
    shutil.rmtree(folder, ignore_errors=True)
    if os.path.exists(folder):
        # Most likely still open by a second, parallel save; the sweeper retries later.
        print(f"Could not fully delete {folder}; will retry.")
        with tasks_lock:
            task["serverRemoved"] = None
            task["_completed_at"] = time.time()


def stream_and_mark_saved(task_id, path, size):
    """Send the file in chunks; once every byte has gone out, mark it saved.

    The sweeper deletes saved files KEEP_AFTER_SAVE_SECONDS later. If the
    connection drops mid-way, the generator is closed early and nothing is marked.
    """
    sent = 0
    with open(path, "rb") as f:
        while chunk := f.read(1024 * 1024):
            sent += len(chunk)
            yield chunk
    if sent >= size:
        update_task(task_id, saved=True, _saved_at=time.time())
        print(f"Sent to browser, will remove from server shortly: {os.path.basename(path)}")


def cleanup_sweeper():
    """Delete saved files after the grace period, and files nobody saved in time."""
    while True:
        time.sleep(15)
        now = time.time()
        unsaved_cutoff = now - KEEP_UNSAVED_MINUTES * 60
        saved_cutoff = now - KEEP_AFTER_SAVE_SECONDS
        stale = []
        with tasks_lock:
            for tid, t in download_tasks.items():
                if t.get("serverRemoved") or t["status"] not in ("Completed", "Failed"):
                    continue
                if t.get("saved") and (t.get("_saved_at") or now) < saved_cutoff:
                    stale.append((tid, "saved"))
                elif not t.get("saved") and (t.get("_completed_at") or now) < unsaved_cutoff:
                    stale.append((tid, "expired" if t["status"] == "Completed" else "failed"))
        for tid, reason in stale:
            remove_server_copy(tid, reason)


@app.route("/file/<string:task_id>", methods=["GET"])
def get_file(task_id):
    with tasks_lock:
        task = download_tasks.get(task_id)
        path = task.get("file_path") if task else None
        removed = task.get("serverRemoved") if task else None
    if not task or task["status"] != "Completed" or not path:
        return jsonify({"error": "File not ready"}), 404
    if removed or not os.path.isfile(path):
        message = {
            "saved": "This file was already saved, so it was removed from the server.",
            "expired": f"This file wasn't saved within {KEEP_UNSAVED_MINUTES} minutes, so it was removed. Download it again.",
        }.get(removed, "File was removed from the server")
        return jsonify({"error": message}), 410

    size = os.path.getsize(path)
    name = os.path.basename(path)
    ascii_name = name.encode("ascii", "replace").decode().replace("?", "_").replace('"', "'")
    response = Response(stream_and_mark_saved(task_id, path, size),
                        mimetype=mimetypes.guess_type(name)[0] or "application/octet-stream")
    response.headers["Content-Length"] = str(size)
    response.headers["Content-Disposition"] = (
        f"attachment; filename=\"{ascii_name}\"; filename*=UTF-8''{quote(name)}")
    response.headers["Cache-Control"] = "no-store"
    return response


@app.route("/file/<string:task_id>", methods=["DELETE"])
def discard_file(task_id):
    """Called when a finished item is removed from the queue in the app."""
    with tasks_lock:
        task = download_tasks.get(task_id)
        if not task:
            return jsonify({"error": "Task not found"}), 404
        if task["status"] not in ("Completed", "Failed"):
            return jsonify({"error": "Only finished or failed downloads can be removed"}), 400
    remove_server_copy(task_id, "discarded")
    return jsonify({"message": "Removed from server"}), 200


if __name__ == "__main__":
    if not HAS_FFMPEG:
        print("WARNING: ffmpeg not found. Only single-file formats will be available.")
    threading.Thread(target=cleanup_sweeper, daemon=True).start()
    # Debug mode exposes an interactive debugger, so keep it off by default and
    # bind to localhost only unless explicitly configured.
    app.run(
        debug=os.environ.get("FLASK_DEBUG") == "1",
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", "5000")),
    )
