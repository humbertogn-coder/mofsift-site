/** The copy buttons. They are hidden in the page and appear only when copying works. */
if (navigator.clipboard) {
  for (const button of document.querySelectorAll<HTMLButtonElement>("button.copy")) {
    button.hidden = false;
    button.addEventListener("click", async () => {
      const code = button.closest(".code")?.querySelector("code")?.textContent ?? "";
      const before = button.textContent;
      try {
        await navigator.clipboard.writeText(code.replace(/\n$/, ""));
        button.textContent = "Copied";
      } catch {
        button.textContent = "Select and copy by hand";
      }
      setTimeout(() => (button.textContent = before), 2000);
    });
  }
}
export {};
