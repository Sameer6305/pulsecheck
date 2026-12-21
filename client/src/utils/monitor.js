/** A paused monitor shows "Paused" whatever its last result was. */
export const monitorBadgeStatus = (monitor) => (monitor.isActive ? monitor.lastStatus : 'paused');
