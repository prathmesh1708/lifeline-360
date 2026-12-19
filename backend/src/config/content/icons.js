/**
 * Icons an admin can choose by name. The drawings live with each client:
 *   web  frontend/src/components/ui/Icon.jsx
 * p19-content.test.mjs checks that every name here exists there.
 */
const list = (names) => names.trim().split(/\s+/)

export const ICON_SETS = {
  web: list(`
    activity alert ambulance arrowRight arrowUpDown arrowUpRight badgeCheck bell bellRing
    bike building calendarCheck calendarClock check checkCircle chevronDown chevronRight chevronUp
    clipboardCheck clipboardList clock close creditCard crown droplet droplets fileHeart
    fileText flask globe handHeart headset heartHandshake heartPulse home hospital
    idCard info languages list locate lock map mail mapPin
    menu message microscope minus navigation package packageCheck phone phoneCall
    pill plus qrCode route scale search shieldCheck shieldPlus siren
    smartphone sparkles spinner star stethoscope store testTube testTubes timer
    upload userCheck user users wallet
  `),
}
