import { io, Socket } from 'socket.io-client';

let socket: Socket | null = null;

export function initializeWebSocket() {
    // Use current page protocol and host for WebSocket connection
    // This works with both localhost and ngrok URLs
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = import.meta.env.VITE_WS_URL || `${window.location.origin}`;

    if (socket?.connected) {
        console.log('WebSocket already connected');
        return socket;
    }

    socket = io(wsUrl, {
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionAttempts: 5
    });

    socket.on('connect', () => {
        console.log('✓ WebSocket connected');
    });

    socket.on('disconnect', (reason) => {
        console.log('WebSocket disconnected:', reason);
    });

    socket.on('connect_error', (error) => {
        console.error('WebSocket connection error:', error);
    });

    return socket;
}

export function getSocket(): Socket {
    if (!socket) {
        return initializeWebSocket();
    }
    return socket;
}

export function disconnectWebSocket() {
    if (socket) {
        socket.disconnect();
        socket = null;
    }
}
