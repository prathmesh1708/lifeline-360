/**
 * What each side sees of a delivery. Pure: no database reads, so it can be
 * called from a service, a controller or a socket emit.
 *
 * Phone numbers are not exchanged between the rider and the customer, the same
 * rule the medicine order view follows. The rider does get the pharmacy's
 * phone — they have to find the counter.
 */
export function deliveryOut(d, viewer = 'customer') {
  if (!d) return null
  const obj = typeof d.toObject === 'function' ? d.toObject() : d
  const base = {
    id: obj._id,
    code: obj.code,
    status: obj.status,
    paymentMethod: obj.paymentMethod,
  }

  if (viewer === 'rider') {
    return {
      ...base,
      /** The order to ask the pharmacy for. Null until `order` is populated. */
      orderCode: obj.order?.code ?? null,
      pickup: obj.pickup,
      drop: obj.drop,
      /** What to collect at the door: 0 when the order is already paid. */
      collectAmount: obj.collectAmount ?? 0,
      deliveryFee: obj.deliveryFee ?? 0,
      /** What the rider keeps: the fee less Lifeline's cut (rounded as ledger split() does). */
      earning:
        (obj.deliveryFee ?? 0) -
        Math.floor(((obj.deliveryFee ?? 0) * (obj.commissionPercent ?? 0)) / 100),
      acceptBy: obj.offer?.expiresAt ?? null,
      distanceKm: obj.offers?.at?.(-1)?.distanceKm ?? null,
      etaMinutes: obj.offers?.at?.(-1)?.etaMinutes ?? null,
      pickedUpAt: obj.times?.pickedUpAt ?? null,
    }
  }

  if (viewer === 'customer') {
    const { phone, ...pickup } = obj.pickup || {}
    return {
      ...base,
      /** Name, vehicle and plate only — never the rider's number. */
      rider: obj.riderSnapshot?.name
        ? {
            name: obj.riderSnapshot.name,
            vehicle: obj.riderSnapshot.vehicle,
            plate: obj.riderSnapshot.plate,
          }
        : null,
      pickup: { name: pickup.name, area: pickup.area },
      times: obj.times,
    }
  }

  return { ...obj, id: obj._id }
}
