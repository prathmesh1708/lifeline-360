/**
 * Links typed in the admin panel: a page of this site ("/partners"), a spot on
 * the page ("#plans"), or somewhere else (https:, tel:, mailto:).
 */
export const isOutside = (link) => /^[a-z][a-z\d+.-]*:/i.test(link)

/** True when a link leads to ambulance booking, which keeps its red styling. */
export const isAmbulanceLink = (link) => /ambulance/i.test(link || '')
