import type { PartnerState } from '../api/partner';

/**
 * Where a driver who is still registering lands after sign-in: the first
 * unfinished step, with the earlier steps underneath so Back walks through
 * them. The top screen gets `resumed` when something was already saved.
 * Medicine delivery riders get a bike / scooter step instead of the ambulance one.
 */
export function registrationStack(state: PartnerState | null) {
  const p = state?.partner;
  const vehicleStep = p?.role === 'medicine_delivery' ? 'RiderVehicle' : 'VehicleDetails';
  const routes: { name: string; params?: { resumed: boolean } }[] = [{ name: 'DriverDetails' }];
  if (p?.profileCompleted) routes.push({ name: vehicleStep });
  if (p?.profileCompleted && p.details?.vehicle?.plate) routes.push({ name: 'DocumentList' });
  const resumed = Boolean(p?.profileCompleted);
  routes[routes.length - 1] = { ...routes[routes.length - 1], params: { resumed } };
  return { index: routes.length - 1, routes };
}
