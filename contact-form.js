const form = document.querySelector("#contact-form");
const statusMessage = document.querySelector("#contact-form-status");
const contactDialog = document.querySelector("#contact-dialog");
const openButton = document.querySelector("#open-contact-form");
const closeButton = document.querySelector("#close-contact-form");
const fallbackMessage = document.querySelector("#contact-form-fallback");

if (
  form instanceof HTMLFormElement &&
  statusMessage instanceof HTMLElement &&
  contactDialog instanceof HTMLDialogElement &&
  openButton instanceof HTMLButtonElement &&
  closeButton instanceof HTMLButtonElement &&
  fallbackMessage instanceof HTMLElement
) {
  const isLocalHost = ["localhost", "127.0.0.1"].includes(window.location.hostname);
  const endpoint = isLocalHost
    ? "http://127.0.0.1:54321/functions/v1/contact"
    : form.dataset.endpoint.trim();
  const submitButton = form.querySelector('button[type="submit"]');

  if (endpoint && submitButton instanceof HTMLButtonElement && typeof contactDialog.showModal === "function") {
    openButton.hidden = false;
    form.hidden = false;
    fallbackMessage.hidden = true;
    statusMessage.textContent = "";

    openButton.addEventListener("click", () => contactDialog.showModal());
    closeButton.addEventListener("click", () => contactDialog.close());
    contactDialog.addEventListener("keydown", (event) => {
      if (event.key === "Escape") contactDialog.close();
    });
    contactDialog.addEventListener("close", () => openButton.focus());
    const isPointInsideDialog = (clientX, clientY) => {
      const bounds = contactDialog.getBoundingClientRect();
      return clientX >= bounds.left &&
        clientX <= bounds.right &&
        clientY >= bounds.top &&
        clientY <= bounds.bottom;
    };

    contactDialog.addEventListener("click", (event) => {
      if (
        event.target === contactDialog &&
        !isPointInsideDialog(event.clientX, event.clientY)
      ) {
        contactDialog.close();
      }
    });

    const closeOnOutsideGesture = (event) => {
      if (!contactDialog.open) return;

      const touch = event.changedTouches?.[0] ?? event.touches?.[0];
      const point = touch ?? event;
      const hasCoordinates =
        Number.isFinite(point.clientX) && Number.isFinite(point.clientY);

      if (
        hasCoordinates
          ? !isPointInsideDialog(point.clientX, point.clientY)
          : !(event.target instanceof Node && contactDialog.contains(event.target))
      ) {
        contactDialog.close();
      }
    };

    document.addEventListener("wheel", closeOnOutsideGesture, { capture: true, passive: true });
    document.addEventListener("touchmove", closeOnOutsideGesture, { capture: true, passive: true });

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;

      const formData = new FormData(form);
      submitButton.disabled = true;
      statusMessage.textContent = "Sending your message...";

      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: formData.get("name"),
            email: formData.get("email"),
            message: formData.get("message"),
            company: formData.get("company"),
          }),
        });

        if (response.status === 502) {
          form.reset();
          statusMessage.textContent = "Your message was saved, but its email notification failed. Please do not submit it again.";
          return;
        }

        if (!response.ok) {
          throw new Error(`Contact endpoint returned ${response.status}`);
        }

        form.reset();
        statusMessage.textContent = "Thanks for reaching out. Your message has been received.";
      } catch (error) {
        console.error("Unable to submit contact form.", error);
        statusMessage.textContent = "Your message could not be sent. Please email me using the address above.";
      } finally {
        submitButton.disabled = false;
      }
    });
  }
}
