import ServiceSlogans from "./ServiceSlogans.jsx";

export default function CantineBanner({ link, error }) {
  return (
    <section className="cb-card" aria-label="Notification et accès au choix de la cantine">
      <div className="cb-photo">
        <img src="/Cantine.jpeg" alt="Repas de la cantine" loading="lazy" />
      </div>
      <div className="cb-copy">
        <ServiceSlogans service="cantine" variant="banner" />
        <p className="cb-tag">Cliquez, Choisissez, Savourez.</p>
      </div>
      {link ? (
        <a className="cb-cta" href={link} target="_blank" rel="noopener noreferrer">
          Choisir mon repas <span aria-hidden="true">→</span>
        </a>
      ) : (
        <span className="cb-empty">
          {error || "Lien en attente de configuration par le RH."}
        </span>
      )}
    </section>
  );
}
