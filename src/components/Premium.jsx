import { motion as Motion } from "motion/react";
import { ArrowLeft, CheckCircle } from "lucide-react";
import { useNavigate } from "react-router-dom";
import "../styles/Premium.css";
import { useState } from "react";

const Premium = () => {
  const navigate = useNavigate();
  const [activePlan, setActivePlan] = useState(
    () => localStorage.getItem("vitalsense.plan") || "Free"
  );
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMessage, setModalMessage] = useState("");

  const handleSelectPlan = (planTitle) => {
    if (planTitle === activePlan) {
      setModalMessage(`You are currently on the ${planTitle} plan.`);
      setIsModalOpen(true);
      return;
    }
    setActivePlan(planTitle);
    localStorage.setItem("vitalsense.plan", planTitle);
    setModalMessage(`Your workspace is now previewing the ${planTitle} experience.`);
    setIsModalOpen(true);
  };

  const plans = [
    {
      title: "Free",
      price: "₹0",
      features: [
        "All four modes: Therapy, Doctor, Work & Personal",
        "AI responses & guided reflection",
        "Mood check-ins & private timeline",
        "Private journaling on this device",
        "Goal tracking & milestone suggestions",
        "Voice conversations with Cloudy Orb",
      ],
      button: activePlan === "Free" ? "Current Plan" : "Switch to Free",
    },
    {
      title: "Pro (Monthly)",
      price: "₹199/month",
      features: [
        "Unlimited conversations across all four modes",
        "Smart session saving & full conversation history",
        "Expressive neural voice replies (Mia, Aria, Sofia, Jason, Leo)",
        "Daily emotional check-ins & guided journaling",
        "Goal setting, tracking & tailored action plans",
        "Custom ambient themes (Dark, Plum, Ocean, Sunset, Aurora)",
      ],
      button: activePlan === "Pro (Monthly)" ? "Current Plan" : "Activate Pro",
    },
    {
      title: "Pro+ (Yearly)",
      price: "₹3,999/year",
      features: [
        "All Pro features included",
        "Deep reflection prompts & pattern insights",
        "Advanced journaling & mood correlation tracking",
        "Customizable companion tone and voice style",
        "Priority response speed & early feature access",
        "All ambient themes & workspace presets",
      ],
      button: activePlan === "Pro+ (Yearly)" ? "Current Plan" : "Activate Pro+",
    },
  ];

  return (
    <div className="premium-page">
      <div style={{ width: "100%", maxWidth: 1120, display: "flex", justifyContent: "flex-start", marginBottom: 12 }}>
        <button
          type="button"
          onClick={() => navigate("/")}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 14px",
            borderRadius: 12,
            border: "1px solid rgba(255,255,255,0.14)",
            background: "rgba(255,255,255,0.06)",
            color: "#f7f8fb",
            fontSize: 14,
          }}
        >
          <ArrowLeft size={16} /> Back to Vital Sense
        </button>
      </div>
      <Motion.h1
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
        className="premium-title"
      >
        Vital Sense Pro
      </Motion.h1>
      <p className="premium-sub">Unlock the full potential with Pro plans</p>

      <div className="plans-container">
        {plans.map((plan, idx) => (
          <Motion.div
            key={plan.title}
            className="plan-card glass-card"
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.45, delay: idx * 0.12 }}
          >
            <h2>{plan.title}</h2>
            <h3>{plan.price}</h3>
            <ul>
              {plan.features.map((f, i) => (
                <li key={i}>
                  <CheckCircle size={18} style={{ marginRight: "8px", flexShrink: 0 }} />
                  {f}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="upgrade-btn"
              onClick={() => handleSelectPlan(plan.title)}
            >
              {plan.button}
            </button>
          </Motion.div>
        ))}
      </div>

      {isModalOpen && (
        <div className="modal-overlay" onClick={() => setIsModalOpen(false)}>
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <p>{modalMessage}</p>
            <button type="button" onClick={() => setIsModalOpen(false)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Premium;
