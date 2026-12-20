// Small helpers so every route reports errors the same way.

// Throw this when we know what the HTTP status should be.
function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  throw error;
}

// Turn any error into a JSON response.
// Errors with no status are treated as storage problems (503).
function sendError(res, error) {
  const status = error.status || 503;
  let message = error.message;
  if (status === 503) {
    console.error(error.message);
    message = "Storage is unavailable. Check the server configuration.";
  }
  res.status(status).json({ error: message });
}

module.exports = { fail, sendError };
