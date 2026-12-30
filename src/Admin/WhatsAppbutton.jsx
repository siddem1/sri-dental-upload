import { MessageCircle } from "lucide-react";
import "./WhatsAppbutton.css";

function indianMobile(value) {
  const number = String(value ?? "").replace(/[\s()-]/g, "");

  const match = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(number);

  return match ? "91" + match[1] : "";
}

function generateMessage(status, date, time) {
  const greeting = "Hello,\n\n";
  const closing = "\n\nThank you,\nSri Dental Clinic";

  switch (status) {
    case "Pending Admin Review":
      return (
        greeting +
        "We have received your appointment request.\n" +
        "Our clinic team will contact you shortly." +
        closing
      );

    case "Confirmed":
      if (!date || !time) return "";

      return (
        greeting +
        "Your appointment has been confirmed successfully.\n\n" +
        `📅 Date: ${date}\n` +
        `🕐 Time: ${time} IST` +
        closing
      );

    case "Reschedule Requested":
      return (
        greeting +
        "We have received your rescheduling request. " +
        "Our team will contact you with available timings." +
        closing
      );

    case "Awaiting Customer Confirmation":
      return (
        greeting +
        "An alternative appointment time is available. " +
        "Please contact our clinic to confirm your preference." +
        closing
      );

    case "Cancelled":
      return (
        greeting +
        "Your appointment has been cancelled. " +
        "Please contact us if you would like to book again." +
        closing
      );

    case "Completed":
      return (
        greeting +
        "Thank you for visiting Sri Dental Clinic. " +
        "We would appreciate your feedback." +
        closing
      );

    case "No-show":
      return (
        greeting +
        "We missed you at your scheduled appointment. " +
        "Please contact us if you would like to reschedule." +
        closing
      );

    default:
      return "";
  }
}

export default function WhatsAppButton({
  phone,
  consent,
  status,
  date,
  time,
}) {
  const mobile = indianMobile(phone);

  const message = generateMessage(status, date, time);

  const disabledReason =
    consent !== true
      ? "WhatsApp consent is required."
      : !mobile
      ? "Invalid mobile number."
      : !message
      ? "Message unavailable for this appointment."
      : "";

  const handleWhatsApp = () => {
    if (disabledReason) return;

    const approved = window.confirm(
      `Open WhatsApp for the number ending in ${mobile.slice(-4)}?\n\n${message}`
    );

    if (!approved) return;

    const url =
      `https://wa.me/${mobile}?text=${encodeURIComponent(message)}`;

    window.open(url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="sd-whatsapp-wrapper">
      <button
        type="button"
        className="sd-whatsapp-button"
        onClick={handleWhatsApp}
        disabled={Boolean(disabledReason)}
        title={disabledReason || "Open WhatsApp"}
      >
        <MessageCircle size={19} />
        Send WhatsApp
      </button>

      {disabledReason && (
        <small className="sd-whatsapp-note">
          {disabledReason}
        </small>
      )}
    </div>
  );
}