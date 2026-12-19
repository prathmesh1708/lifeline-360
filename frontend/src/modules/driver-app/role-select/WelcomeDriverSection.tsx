import { content } from '../api/content'

export default function WelcomeDriverSection() {
  return (
    <section className="rs-welcome">
      <h1>{content('driver.choice.title')}</h1>
      <p>{content('driver.choice.text')}</p>
    </section>
  )
}
