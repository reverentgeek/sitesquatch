// Whether the process that started `ssqch serve` is still there. On Windows, a process that ends
// sends its children nothing: stopping the `npx` that ran `ssqch serve` left the server running,
// on its port, for hours (the Windows runs, 2026-12-02). Elsewhere a signal reaches the server, and
// `nohup ssqch serve &` means it to outlive the shell, so only Windows watches.

/** Calls `gone` once, when process `pid` is no longer running; checks every `every` ms. The timer doesn't keep the process alive. Returns a function that stops watching. */
export function watchParent(pid: number, gone: () => void, every = 2000): () => void {
	const timer = setInterval(() => {
		try {
			process.kill(pid, 0);
		} catch (err) {
			// EPERM is a process that's there and someone else's.
			if ((err as NodeJS.ErrnoException).code !== "ESRCH") return;
			clearInterval(timer);
			gone();
		}
	}, every);
	timer.unref();
	return () => clearInterval(timer);
}
