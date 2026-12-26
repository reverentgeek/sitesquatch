// A Copy button for a prompt or a command. The text stays on the page even when the browser won't
// let us copy it, and the button is hidden without JavaScript.
customElements.define("copy-prompt", class extends HTMLElement {
	connectedCallback() {
		const button = this.querySelector("button");
		const text = this.querySelector("p, code");
		const status = this.querySelector("[role=status]");
		const say = (words) => { status.textContent = button.lastChild.textContent = words; };
		if (!navigator.clipboard?.writeText) return;
		button.hidden = false;
		button.onclick = async () => {
			try {
				await navigator.clipboard.writeText(text.textContent.trim());
				say("Copied");
			} catch {
				window.getSelection()?.selectAllChildren(text);
				say("Selected");
			}
		};
	}
});
