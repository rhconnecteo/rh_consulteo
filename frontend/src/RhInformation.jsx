function MegaphoneIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 11v2a2 2 0 0 0 2 2h2l9 5V4l-9 5H5a2 2 0 0 0-2 2Z" />
      <path d="M7 15l2 5h3l-2.2-6.2M19 9a4 4 0 0 1 0 6M21 6a8 8 0 0 1 0 12" />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M10.3 3.9 2.7 17a2 2 0 0 0 1.7 3h15.2a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
      <path d="M12 9v4M12 17h.01" />
    </svg>
  );
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      <path d="M10 21h4" />
    </svg>
  );
}

function SparkleIcon() {
  return (
    <svg className="rh-sparkle" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="m12 1 2.2 7.3L21.5 11l-7.3 2.2L12 20.5l-2.2-7.3L2.5 11l7.3-2.7L12 1Zm7 14 .9 2.6 2.6.9-2.6.9L19 22l-.9-2.6-2.6-.9 2.6-.9L19 15Z" />
    </svg>
  );
}

export default function RhInformation({ text, link, urgent = false, error }) {
  const hasText = !!text;
  const className = `rh-card${hasText ? " is-live" : ""}${urgent ? " is-urgent" : ""}`;

  return (
    <section
      className={className}
      aria-label="Information RH"
      aria-live={urgent ? "assertive" : "polite"}
      role={urgent ? "alert" : undefined}
    >
      {hasText && (
        <span className="rh-sparkle-field" aria-hidden="true">
          {Array.from({ length: 12 }, (_, index) => <i key={index} />)}
        </span>
      )}
      <header className="rh-head">
        <span className="rh-icon"><MegaphoneIcon /></span>
        <span className="rh-label">INFORMATION RH</span>
        {urgent ? (
          <span className="rh-priority"><BellIcon /><AlertIcon /><SparkleIcon /> URGENT</span>
        ) : hasText ? (
          <span className="rh-live"><BellIcon /><SparkleIcon /> À lire</span>
        ) : null}
      </header>
      <p className="rh-text">
        {hasText ? text : "Aucune information RH n’a été publiée pour le moment."}
      </p>
      {link && (
        <a className="rh-cta" href={link} target="_blank" rel="noopener noreferrer">
          Savoir plus
        </a>
      )}
      {error && <span className="rh-error" role="alert">{error}</span>}
    </section>
  );
}
