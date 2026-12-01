export async function activateLicense(id, status = "active") {
  return { id, status, updatedAt: new Date().toISOString() };
}
