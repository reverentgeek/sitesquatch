// The assignment stays on the page even when the browser won't let us copy it.
customElements.define("copy-prompt", class extends HTMLElement {
	connectedCallback() {
		const button = this.querySelector("button");
		const prompt = this.querySelector("p");
		const status = this.querySelector("span");
		if (!navigator.clipboard?.writeText) return;
		button.hidden = false;
		button.onclick = async () => {
			try {
				await navigator.clipboard.writeText(prompt.textContent.trim());
				status.textContent = "Prompt copied.";
			} catch {
				window.getSelection()?.selectAllChildren(prompt);
				status.textContent = "Use your browser’s Copy command.";
			}
		};
	}
});
