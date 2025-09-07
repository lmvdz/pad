export class PAD_WebSocket {
    protected static _singleton: PAD_WebSocket
    private static createInstance() {
        if (!PAD_WebSocket._singleton) {
            PAD_WebSocket._singleton = new PAD_WebSocket();
        }
        return PAD_WebSocket._singleton;
    }
    public static getInstance() {
        return PAD_WebSocket.createInstance();
    }
    private ws: WebSocket | null = null;
    connected: boolean = false;
    url: string = '';
    connect(url: string, callback: (ws: WebSocket, alreadyConnected: boolean) => void) {
        if (this.ws && this.connected) {
            if (this.url === url) return callback(this.ws, true);
            this.disconnect(() => {
                this.connect(url, callback);
            });
            return;
        }
        this.url = url;
        this.ws = new WebSocket(url);
        callback(this.ws, false);
        this.ws.addEventListener('open', () => {
            this.connected = true;
        });
        this.ws.addEventListener('close', () => {
            this.connected = false;
        });
    }
    disconnect(callback: () => void) {
        if (this.ws) {
            this.ws.close();
            this.ws = null;
            callback();
        }
    }
    getWebSocket() : WebSocket | null {
        return this.ws;
    }
}