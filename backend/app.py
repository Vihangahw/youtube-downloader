from flask import Flask, request, jsonify
from flask_cors import CORS
import threading
import uuid
import yt_dlp
import os
import re
import unicodedata
import string

app = Flask(__name__)
CORS(app, resources={r"/*": {"origins": "http://localhost:3000"}})

download_tasks = {}
OUTPUT_DIR = "downloads"
os.makedirs(OUTPUT_DIR, exist_ok=True)

# Function to sanitize file names
def sanitize_filename(filename):
    valid_chars = "-_.() %s%s" % (string.ascii_letters, string.digits)
    filename = unicodedata.normalize('NFKD', filename).encode('ASCII', 'ignore').decode('ASCII')
    filename = ''.join(c if c in valid_chars else '_' for c in filename)
    filename = filename.strip().strip('.')
    return filename if filename else "video"

def download_video(task_id, url, start_time, end_time):
    print(f"Starting download for Task ID: {task_id}, URL: {url}")
    download_tasks[task_id]['status'] = 'Downloading'
    download_tasks[task_id]['progress'] = 0

    ydl_opts = {
        'format': 'bestvideo+bestaudio/best',
        'outtmpl': f'{OUTPUT_DIR}/{sanitize_filename(download_tasks[task_id]["title"])}.%(ext)s',
        'progress_hooks': [lambda d: update_progress(task_id, d)],
        'continuedl': True,
    }

    if start_time and end_time:
        print(f"Clipping from {start_time} to {end_time}")
        ydl_opts['postprocessor_args'] = ['-ss', start_time, '-to', end_time]

    try:
        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            ydl.download([url])
        download_tasks[task_id]['status'] = 'Completed'
        download_tasks[task_id]['progress'] = 100
        download_tasks[task_id]['file_path'] = f'{OUTPUT_DIR}/{sanitize_filename(download_tasks[task_id]["title"])}.mp4'
        print(f"Download completed for Task ID: {task_id}")
    except Exception as e:
        download_tasks[task_id]['status'] = 'Failed'
        download_tasks[task_id]['error'], not str
        print(f"Download failed for Task ID: {task_id}: {e}")

def update_progress(task_id, d):
    if d['status'] == 'downloading':
        if '_percent_str' in d:
            percent_str = re.sub(r'\x1B\[[0-?]*[ -/]*[@-~]', '', d['_percent_str'])
            try:
                percent = float(percent_str.replace('%', '').strip())
                download_tasks[task_id]['progress'] = min(percent, 100)
            except ValueError as e:
                print(f"Error parsing progress for Task ID {task_id}: {e}")
                download_tasks[task_id]['progress'] = 0
    elif d['status'] == 'finished':
        download_tasks[task_id]['progress'] = 100

@app.route('/download', methods=['POST'])
def start_download():
    data = request.json
    if not data or 'url' not in data:
        return jsonify({'error': 'URL is required'}), 400

    url = data['url']
    start_time = data.get('startTime')
    end_time = data.get('endTime')
    task_id = str(uuid.uuid4())

    # Extract video title
    try:
        with yt_dlp.YoutubeDL({'quiet': True}) as ydl:
            info = ydl.extract_info(url, download=False)
            title = info.get('title', 'video')
    except Exception as e:
        return jsonify({'error': f'Failed to extract video title: {str(e)}'}), 400

    download_tasks[task_id] = {
        'url': url,
        'startTime': start_time,
        'endTime': end_time,
        'status': 'Pending',
        'progress': 0,
        'title': title,
        'error': ''
    }

    thread = threading.Thread(target=download_video, args=(task_id, url, start_time, end_time))
    thread.start()
    return jsonify({'message': 'Download initiated', 'taskId': task_id, 'title': title}), 202

@app.route('/retry/<string:task_id>', methods=['POST'])
def retry_download(task_id):
    task_info = download_tasks.get(task_id)
    if not task_info:
        return jsonify({'error': 'Task not found'}), 404
    if task_info['status'] != 'Failed':
        return jsonify({'error': 'Can only retry failed downloads'}), 400

    task_info['status'] = 'Pending'
    task_info['progress'] = 0
    task_info.pop('error', None)

    thread = threading.Thread(target=download_video, args=(
        task_id,
        task_info['url'],
        task_info['startTime'],
        task_info['endTime']
    ))
    thread.start()
    return jsonify({'message': 'Retry initiated', 'taskId': task_id, 'title': task_info['title']}), 202

@app.route('/status/<string:task_id>', methods=['GET'])
def get_download_status(task_id):
    task_info = download_tasks.get(task_id)
    if not task_info:
        return jsonify({'error': 'Task not found'}), 404
    return jsonify(task_info), 200

if __name__ == '__main__':
    app.run(debug=True, host='0.0.0.0', port=5000)