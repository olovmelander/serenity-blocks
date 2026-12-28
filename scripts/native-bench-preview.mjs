import { once } from 'node:events';
import { createRequire } from 'node:module';
import { parentPort, Worker, workerData } from 'node:worker_threads';

// Vite preview calls process.exit() on SIGTERM, racing the launcher's cleanup
// of its Electron process, profile and report. Keep that listener off the main thread.
if (parentPort && workerData?.nativeBenchRoot) {
    const { preview } = createRequire(import.meta.url)('vite');
    const server = await preview({
        root: workerData.nativeBenchRoot,
        configFile: false,
        preview: {
            host: '127.0.0.1', port: 0, open: false, cors: false,
        },
    });
    parentPort.postMessage(server.httpServer.address().port);
}

export async function startPreview(root, signal) {
    const worker = new Worker(new URL(import.meta.url), { workerData: { nativeBenchRoot: root } });
    try {
        const [port] = await once(worker, 'message', { signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]) });
        return { baseUrl: `http://127.0.0.1:${port}`, close: () => worker.terminate() };
    } catch (error) {
        await worker.terminate();
        throw error;
    }
}
