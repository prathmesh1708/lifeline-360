import logo from './lifeline-logo.png'

export default function LifelineBrandHeader() {
  return (
    <header className="rs-brand">
      <span className="rs-logo">
        <img src={logo} alt="" width={288} height={288} decoding="async" />
      </span>
      <p className="rs-name">
        Lifeline <span>360</span>
      </p>
      <p className="rs-tagline">Care. Deliver. Save Lives.</p>
    </header>
  )
}
