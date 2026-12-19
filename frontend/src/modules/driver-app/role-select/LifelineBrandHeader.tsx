import { pictureSrc } from '@/modules/app-kit/pictureSrc'
import { content } from '../api/content'
import { pictureSource } from '../api/pictures'
import builtInLogo from './lifeline-logo.png'

export default function LifelineBrandHeader() {
  const words = content('driver.choice.name').split(' ')
  const last = words.length > 1 ? words.pop() : ''
  return (
    <header className="rs-brand">
      <span className="rs-logo">
        <img
          src={pictureSrc(pictureSource(content('driver.choice.logo'))) || builtInLogo}
          alt=""
          width={288}
          height={288}
          decoding="async"
        />
      </span>
      <p className="rs-name">
        {words.join(' ')} <span>{last}</span>
      </p>
      <p className="rs-tagline">{content('driver.choice.tagline')}</p>
    </header>
  )
}
