// Only iPhones and iPads have this property.
const { standalone } = navigator as { standalone?: boolean };
export const onIPhone = standalone !== undefined;
/** Started from the Home Screen, instead of in a browser. */
export const inApp = standalone === true || matchMedia('(display-mode: standalone)').matches;
