const FONT = "'Inter', 'Segoe UI', system-ui, sans-serif";
const INK = "#17383D";
const BORDER = "#DCE8E2";
const SHADOW = "9px 10px 22px rgba(73,101,92,.13), -7px -7px 18px rgba(255,255,255,.9), inset 1px 1px 0 rgba(255,255,255,.78)";
const SHADOW_SM = "4px 5px 11px rgba(73,101,92,.12), -3px -3px 9px rgba(255,255,255,.86), inset 1px 1px 0 rgba(255,255,255,.72)";
const SHADOW_BUTTON = "4px 5px 10px rgba(15,107,115,.17), -3px -3px 8px rgba(255,255,255,.8), inset 1px 1px 0 rgba(255,255,255,.22)";
const SURFACE = "linear-gradient(145deg, #FBFDFC 0%, #EFF6F2 100%)";

const card = { background: SURFACE, border: `1px solid ${BORDER}`, borderRadius: 18, boxShadow: SHADOW };
const button = { borderRadius: 9, border: "1px solid transparent", fontFamily: FONT, fontWeight: 600 };
const solid = (color) => ({ ...button, background: color, color: "#FFFFFF", boxShadow: SHADOW_BUTTON });
const soft = (background, color) => ({ ...button, background, color, boxShadow: SHADOW_SM });

export const CLAY_S = {
  page: { fontFamily: FONT, color: INK },
  h1: { fontFamily: FONT, fontSize: 26, fontWeight: 700, letterSpacing: "-.02em", color: INK, textShadow: "0 1px 0 rgba(255,255,255,.8)" },
  sub: { color: "#647975", fontWeight: 500 },
  month: { fontFamily: FONT, fontWeight: 650 },

  primary: solid("#0B565D"),
  ok: solid("#246C48"),
  danger: solid("#A23A32"),
  dangerOutline: soft("#FFF0EE", "#A23A32"),
  ghost: soft("#F3F7F6", INK),
  iconClose: soft("#FFF0EE", "#A23A32"),

  seg: { background: "linear-gradient(145deg, #E8F0EC, #F5F9F6)", borderRadius: 14, padding: 5, boxShadow: "inset 3px 3px 7px rgba(73,101,92,.12), inset -3px -3px 7px rgba(255,255,255,.9)" },
  segOn: soft("linear-gradient(145deg, #FFFFFF, #F1F7F3)", "#0F6B73"),
  segOff: { ...button, color: "#647975", boxShadow: "none" },

  calendar: card,
  side: card,
  sideCollapsed: card,
  returnDashboard: card,
  dashboardListPanel: card,
  chartPanel: card,
  peopleAside: card,
  collaboratorPanel: card,
  modal: { ...card, borderRadius: 16 },
  dashboardMetric: { borderRadius: 16, borderLeft: "none", borderRight: "none", borderBottom: "none", boxShadow: SHADOW_SM },
  dashboardMetricSelected: { boxShadow: "0 0 0 2px rgba(15,107,115,.16), 6px 7px 14px rgba(73,101,92,.12), -4px -4px 10px rgba(255,255,255,.85)" },
  dashboardMetricValue: { fontFamily: FONT, fontSize: 32, fontWeight: 700 },
  dashboardSectionTitle: { fontFamily: FONT, fontWeight: 650 },

  stat: { borderRadius: 10 },
  returnMetric: { borderRadius: 10, boxShadow: SHADOW_SM },
  badge: { boxShadow: "none", fontWeight: 650 },
  peopleGroup: { borderRadius: 10, boxShadow: SHADOW_SM },
  searchInput: { borderRadius: 11, boxShadow: "inset 3px 3px 6px rgba(73,101,92,.1), inset -3px -3px 6px rgba(255,255,255,.88)" },
  input: { borderRadius: 11, boxShadow: "inset 3px 3px 6px rgba(73,101,92,.1), inset -3px -3px 6px rgba(255,255,255,.88)" },
  toast: { background: "linear-gradient(145deg, #0F7379, #0B565D)", borderLeft: "none", borderRadius: 14, boxShadow: SHADOW_BUTTON },
  error: { borderRadius: 14, boxShadow: SHADOW_SM },

  sideTabActive: { background: "linear-gradient(145deg, #E4F2EC, #F4FAF6)", borderRadius: 11, boxShadow: "inset 2px 2px 5px rgba(73,101,92,.1), inset -2px -2px 5px rgba(255,255,255,.85)" },
  weekScroll: { border: `1px solid ${BORDER}`, borderRadius: 14, boxShadow: SHADOW_SM },
  weekAppointment: { borderRadius: 11, boxShadow: SHADOW_SM },
  weekFree: soft("linear-gradient(145deg, #E5F4EB, #F4FBF6)", "#246C48"),
  weekUrgent: soft("linear-gradient(145deg, #FFF0D7, #FFF9EC)", "#87500A"),
  weekOther: soft("linear-gradient(145deg, #E9F0F9, #F7FAFF)", "#235580"),
  weekBlock: soft("linear-gradient(145deg, #FFF0D7, #FFF9EC)", "#87500A"),
  weekUnblock: soft("linear-gradient(145deg, #E5F4EB, #F4FBF6)", "#246C48"),
  th: { background: "#0F6B73", fontFamily: FONT },
};


