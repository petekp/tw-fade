export function isValidAssetBase(value) {
  return (
    typeof value === "string" &&
    /^(?:\.\.?\/|\/(?!\/)|https:\/\/[^/\s<>"'?#\\]+\/)/.test(value) &&
    value.endsWith("/") &&
    !/[\s<>"'?#\\]/.test(value)
  );
}
