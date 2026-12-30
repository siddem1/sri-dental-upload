import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MessageCircle, X } from "lucide-react";
import {
  buildWhatsAppMessage,
  getWhatsAppNotificationType,
  maskIndianMobile,
  openWhatsAppChat,
} from "./whatsAppClickToChat.js";
import "./WhatsAppButton.css";

function WhatsAppButton({ appointment, feedbackUrl, onRequestFeedbackLink }) {
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [preparedFeedbackUrl, setPreparedFeedbackUrl] = useState("");
  const [preparingLink, setPreparingLink] = useState(false);
  const [feedbackError, setFeedbackError] = useState("");
  const triggerRef = useRef(null);
  const dialogRef = useRef(null);
  const textareaRef = useRef(null);

  const consent = appointment?.whatsappConsent === true;
  const phone = appointment?.phone;
  const notificationType = getWhatsAppNotificationType(appointment);
  const disabledReason = !consent
    ? "WhatsApp consent is required."
    : !notificationType
      ? "No message template is available for this appointment status."
      : appointment?.status !== "Completed" && !buildWhatsAppMessage(appointment)
        ? "Confirmed appointment date and time are unavailable."
        : "";

  useEffect(() => {
    if (!isOpen) return undefined;
    textareaRef.current?.focus();

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsOpen(false);
      }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll(
        'button:not([disabled]), textarea:not([disabled])'
      )];
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      triggerRef.current?.focus();
    };
  }, [isOpen]);

  async function openPreview() {
    if (disabledReason) return;
    setFeedbackError("");
    let activeFeedbackUrl = feedbackUrl || preparedFeedbackUrl;
    if (appointment.status === "Completed" && !activeFeedbackUrl) {
      if (!onRequestFeedbackLink) {
        setFeedbackError("A feedback link is unavailable. Ask an administrator to issue one.");
        return;
      }
      setPreparingLink(true);
      try {
        activeFeedbackUrl = await onRequestFeedbackLink();
        setPreparedFeedbackUrl(activeFeedbackUrl);
      } catch (requestError) {
        setFeedbackError(requestError.message || "Unable to prepare a feedback link.");
        setPreparingLink(false);
        return;
      }
      setPreparingLink(false);
    }
    const preparedMessage = buildWhatsAppMessage(appointment, activeFeedbackUrl);
    if (!preparedMessage) {
      setFeedbackError("A feedback link is required for the completion message.");
      return;
    }
    setMessage(preparedMessage);
    setIsOpen(true);
  }

  function openChat() {
    if (!openWhatsAppChat(phone, message, consent)) return;
    setIsOpen(false);
  }

  return (
    <>
      <div className="sd-whatsapp-control">
        <button
          ref={triggerRef}
          type="button"
          className="sd-whatsapp-button"
          onClick={openPreview}
          disabled={Boolean(disabledReason) || preparingLink}
          aria-haspopup="dialog"
          title={disabledReason || "Review a message before opening WhatsApp"}
        >
          <MessageCircle size={17} aria-hidden="true" />
          {preparingLink ? "Preparing link..." : "Send WhatsApp"}
        </button>
        {disabledReason && (
          <span className="sd-whatsapp-disabled-reason" role="status">
            {disabledReason}
          </span>
        )}
        {feedbackError && <span className="sd-whatsapp-disabled-reason" role="alert">{feedbackError}</span>}
      </div>

      {isOpen && createPortal(
        <div
          className="sd-wa-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setIsOpen(false);
          }}
        >
          <section
            ref={dialogRef}
            className="sd-wa-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sd-wa-title"
            aria-describedby="sd-wa-notice"
          >
            <header className="sd-wa-header">
              <div className="sd-wa-heading-icon" aria-hidden="true">
                <MessageCircle size={21} />
              </div>
              <div>
                <span className="sd-wa-kicker">MANUAL MESSAGE</span>
                <h2 id="sd-wa-title">Review WhatsApp message</h2>
              </div>
              <button
                type="button"
                className="sd-wa-close"
                aria-label="Close message preview"
                onClick={() => setIsOpen(false)}
              >
                <X size={20} />
              </button>
            </header>

            <div className="sd-wa-verification">
              <div>
                <span>Patient</span>
                <strong>{appointment.patientName || "Name not provided"}</strong>
              </div>
              <div>
                <span>Recipient</span>
                <strong>{maskIndianMobile(phone)}</strong>
              </div>
              <div>
                <span>Notification type</span>
                <strong>{notificationType}</strong>
              </div>
            </div>

            <label className="sd-wa-message-label" htmlFor="sd-wa-message">
              Prefilled message <span>You can edit this before opening WhatsApp.</span>
            </label>
            <textarea
              ref={textareaRef}
              id="sd-wa-message"
              className="sd-wa-message"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              rows={8}
            />

            <p className="sd-wa-notice" id="sd-wa-notice">
              WhatsApp will open with this message ready to review. Sending is completed manually inside WhatsApp; nothing is sent automatically.
            </p>

            <footer className="sd-wa-actions">
              <button
                type="button"
                className="sd-wa-cancel"
                onClick={() => setIsOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="sd-wa-open"
                disabled={!message.trim()}
                onClick={openChat}
              >
                <MessageCircle size={17} aria-hidden="true" />
                Open WhatsApp
              </button>
            </footer>
          </section>
        </div>,
        document.body
      )}
    </>
  );
}

export default WhatsAppButton;
