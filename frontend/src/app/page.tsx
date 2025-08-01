'use client';
import React, { useState } from 'react';

interface DownloadItem {
    id: number;
    url: string;
    startTime: string;
    endTime: string;
    status: 'Pending' | 'Downloading' | 'Completed' | 'Failed';
    progress: number;
    taskId: string | null;
    error: string;
    title: string;
}

const Home = () => {
    const [downloadItems, setDownloadItems] = useState<DownloadItem[]>([]);
    const [currentUrl, setCurrentUrl] = useState('');
    const [currentStartTime, setCurrentStartTime] = useState('');
    const [currentEndTime, setCurrentEndTime] = useState('');

    const addDownloadItem = async () => {
        if (currentUrl.trim() === '') {
            alert('Please enter a YouTube URL.');
            return;
        }

        const newItem: DownloadItem = {
            id: Date.now(),
            url: currentUrl.trim(),
            startTime: currentStartTime.trim(),
            endTime: currentEndTime.trim(),
            status: 'Pending',
            progress: 0,
            taskId: null,
            error: '',
            title: '',
        };

        try {
            const response = await fetch('http://localhost:5000/download', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    url: newItem.url,
                    startTime: newItem.startTime,
                    endTime: newItem.endTime,
                }),
            });
            const data = await response.json();
            if (response.ok) {
                newItem.taskId = data.taskId;
                newItem.title = data.title || 'Unknown Title';
                setDownloadItems([...downloadItems, newItem]);
                startStatusPolling(newItem.id, data.taskId);
            } else {
                alert(data.error);
            }
        } catch (error) {
            alert('Failed to initiate download: ' + (error as Error).message);
        }

        setCurrentUrl('');
        setCurrentStartTime('');
        setCurrentEndTime('');
    };

    const retryDownload = async (itemId: number, taskId: string | null) => {
        if (!taskId) return;
        try {
            const response = await fetch(`http://localhost:5000/retry/${taskId}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
            });
            const data = await response.json();
            if (response.ok) {
                setDownloadItems((prevItems) =>
                    prevItems.map((item) =>
                        item.id === itemId ? { ...item, status: 'Pending' as const, progress: 0, error: '', title: data.title || item.title } : item
                    )
                );
                startStatusPolling(itemId, taskId);
            } else {
                alert(data.error);
            }
        } catch (error) {
            alert('Failed to retry download: ' + (error as Error).message);
        }
    };

    const startStatusPolling = (itemId: number, taskId: string) => {
        const interval = setInterval(async () => {
            try {
                const response = await fetch(`http://localhost:5000/status/${taskId}`);
                const data = await response.json();
                if (response.ok) {
                    setDownloadItems((prevItems) =>
                        prevItems.map((item) =>
                            item.id === itemId
                                ? { ...item, status: data.status, progress: data.progress, error: data.error || '', title: data.title || item.title }
                                : item
                        )
                    );
                    if (data.status === 'Completed' || data.status === 'Failed') {
                        clearInterval(interval);
                    }
                }
            } catch (error) {
                console.error('Status polling error:', error);
            }
        }, 1000);
    };

    const removeDownloadItem = (id: number) => {
        setDownloadItems((prevItems) => prevItems.filter((item) => item.id !== id));
    };

    return (
        <div className="min-h-screen bg-gradient-to-br from-purple-800 to-indigo-900 text-white p-4 sm:p-8 flex flex-col items-center">
            <h1 className="text-4xl sm:text-5xl font-bold mb-8 text-center drop-shadow-lg">
                Vihanga's YouTube Downloader
            </h1>
            <div className="bg-white bg-opacity-10 backdrop-blur-md p-6 sm:p-8 rounded-2xl shadow-xl w-full max-w-2xl mb-8 border border-purple-400">
                <h2 className="text-2xl font-semibold mb-6 text-center text-black">Add New Download</h2>
                <div className="mb-4">
                    <label htmlFor="youtube-url" className="block text-sm font-medium text-black mb-2">
                        YouTube URL:
                    </label>
                    <input
                        type="text"
                        id="youtube-url"
                        className="w-full p-3 rounded-lg bg-gray-800 bg-opacity-50 border border-purple-500 focus:ring-2 focus:ring-purple-400 focus:border-transparent outline-none text-white placeholder-gray-400"
                        placeholder="e.g., https://www.youtube.com/link-here"
                        value={currentUrl}
                        onChange={(e) => setCurrentUrl(e.target.value)}
                    />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                    <div>
                        <label htmlFor="start-time" className="block text-sm font-medium text-black mb-2">
                            Start Time (HH:MM:SS, optional):
                        </label>
                        <input
                            type="text"
                            id="start-time"
                            className="w-full p-3 rounded-lg bg-gray-800 bg-opacity-50 border border-purple-500 focus:ring-2 focus:ring-purple-400 focus:border-transparent outline-none text-white placeholder-gray-400"
                            placeholder="e.g., 00:01:30"
                            value={currentStartTime}
                            onChange={(e) => setCurrentStartTime(e.target.value)}
                        />
                    </div>
                    <div>
                        <label htmlFor="end-time" className="block text-sm font-medium text-black mb-2">
                            End Time (HH:MM:SS, optional):
                        </label>
                        <input
                            type="text"
                            id="end-time"
                            className="w-full p-3 rounded-lg bg-gray-800 bg-opacity-50 border border-purple-500 focus:ring-2 focus:ring-purple-400 focus:border-transparent outline-none text-white placeholder-gray-400"
                            placeholder="e.g., 00:02:00"
                            value={currentEndTime}
                            onChange={(e) => setCurrentEndTime(e.target.value)}
                        />
                    </div>
                </div>
                <button
                    onClick={addDownloadItem}
                    className="w-full bg-purple-600 hover:bg-purple-700 text-white font-bold py-3 px-6 rounded-xl shadow-lg transition duration-300 ease-in-out transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-purple-400 focus:ring-offset-2 focus:ring-offset-purple-900"
                >
                    Add to Download List
                </button>
            </div>
            {downloadItems.length > 0 && (
                <div className="bg-white bg-opacity-10 backdrop-blur-md p-6 sm:p-8 rounded-2xl shadow-xl w-full max-w-3xl border border-indigo-400">
                    <h2 className="text-2xl font-semibold mb-6 text-black text-center">Download Queue</h2>
                    <div className="space-y-4">
                        {downloadItems.map((item) => (
                            <div
                                key={item.id}
                                className="bg-gray-800 bg-opacity-50 rounded-lg p-4 flex flex-col sm:flex-row items-center justify-between shadow-md border border-gray-700"
                            >
                                <div className="flex-grow mb-3 sm:mb-0 sm:mr-4 text-center sm:text-left">
                                    <p className="font-medium text-lg text-purple-300 break-all">{item.title}</p>
                                    {item.startTime && item.endTime && (
                                        <p className="text-sm text-gray-400">
                                            Clip: {item.startTime} - {item.endTime}
                                        </p>
                                    )}
                                    {!item.startTime && !item.endTime && (
                                        <p className="text-sm text-gray-400">Full Video</p>
                                    )}
                                    <p className="text-sm text-gray-300 mt-1">Status: {item.status}</p>
                                    {item.error && <p className="text-sm text-red-400">Error: {item.error}</p>}
                                    {item.status === 'Downloading' && (
                                        <div className="w-full bg-gray-600 rounded-full h-2.5 mt-2">
                                            <div
                                                className="bg-green-500 h-2.5 rounded-full"
                                                style={{ width: `${item.progress}%` }}
                                            ></div>
                                        </div>
                                    )}
                                </div>
                                <div className="flex flex-col sm:flex-row space-y-2 sm:space-y-0 sm:space-x-2">
                                    {item.status === 'Failed' && (
                                        <button
                                            onClick={() => retryDownload(item.id, item.taskId)}
                                            className="bg-yellow-500 hover:bg-yellow-600 text-white font-bold py-2 px-4 rounded-lg transition duration-200 ease-in-out transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-yellow-400 focus:ring-offset-2 focus:ring-offset-gray-800"
                                        >
                                            Retry
                                        </button>
                                    )}
                                    <button
                                        onClick={() => removeDownloadItem(item.id)}
                                        className="bg-red-500 hover:bg-red-600 text-white font-bold py-2 px-4 rounded-lg transition duration-200 ease-in-out transform hover:scale-105 focus:outline-none focus:ring-2 focus:ring-red-400 focus:ring-offset-2 focus:ring-offset-gray-800"
                                    >
                                        Remove
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
};

export default Home;