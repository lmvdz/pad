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
    connect(url: string, callback: (ws: WebSocket) => void) {
        this.ws = new WebSocket(url);
        callback(this.ws);
    }
    disconnect(callback: () => void) {
        if (this.ws) {
            this.ws.close();
            this.ws = null;
            callback();
        }
    }
}