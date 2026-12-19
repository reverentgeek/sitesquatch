// Show one edit in the starter blog, then the three places that read the post's title.
customElements.define("sighting-demo", class extends HTMLElement {
	connectedCallback() {
		const label = this.querySelector(".kicker");
		const heading = this.querySelector("h2");
		const title = heading.querySelector("span");
		const copies = [...this.querySelectorAll(".copies strong")];
		const correction = this.dataset.correction;
		const original = title.textContent;
		const motion = matchMedia("(prefers-reduced-motion: reduce)");
		const show = (corrected) => {
			heading.style.minHeight = "";
			clearTimeout(this.timer);
			this.toggleAttribute("data-corrected", corrected);
			title.className = "";
			title.textContent = corrected ? correction : original;
			for (const copy of copies) {
				copy.textContent = title.textContent;
				copy.classList.toggle("updated", corrected);
			}
			this.querySelector("figcaption").textContent = corrected ? "In daylight" : "Exhibit A";
			label.textContent = corrected ? "3 places updated" : "Field report";
		};
		const play = () => {
			// Keep the rest of the page still while the headline is only a few letters long.
			heading.style.minHeight = heading.offsetHeight + "px";
			label.textContent = "Editing title";
			title.className = "selected";
			let length = 0;
			const type = () => {
				title.className = "typing";
				title.textContent = correction.slice(0, ++length);
				if (length < correction.length) {
					this.timer = setTimeout(type, 75);
					return;
				}
				title.className = "";
				this.setAttribute("data-corrected", "");
				this.querySelector("figcaption").textContent = "In daylight";
				label.textContent = "Updating site";
				let index = 0;
				const update = () => {
					const copy = copies[index++];
					copy.textContent = correction;
					copy.classList.add("updated");
					if (index < copies.length) this.timer = setTimeout(update, 350);
					else {
						show(true);
						this.timer = setTimeout(restart, 3000);
					}
				};
				this.timer = setTimeout(update, 300);
			};
			this.timer = setTimeout(type, 500);
		};
		let visible = false;
		const restart = () => {
			show(false);
			if (visible && !motion.matches && !document.hidden) this.timer = setTimeout(play, 1600);
		};
		const observer = new IntersectionObserver(([entry]) => {
			visible = entry.isIntersecting && entry.intersectionRatio >= 0.7;
			restart();
		}, { threshold: 0.7 });
		observer.observe(this);
		motion.addEventListener("change", restart);
		document.addEventListener("visibilitychange", restart);
		this.stop = () => {
			observer.disconnect();
			motion.removeEventListener("change", restart);
			document.removeEventListener("visibilitychange", restart);
			show(false);
		};
	}

	disconnectedCallback() {
		this.stop();
	}
});
