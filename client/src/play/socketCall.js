// socket.emit with an ack as a promise that always settles (a timeout answers { success: false }).
export function socketCall(socket, event, payload = {}, timeoutMs = 8000) {
  return new Promise((resolve) => {
    if (!socket || !socket.connected) {
      resolve({ success: false, code: 'offline', error: 'Not connected yet. Try again in a moment.' });
      return;
    }
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      resolve({ success: false, code: 'timeout', error: 'No answer from the server. Try again.' });
    }, timeoutMs);
    socket.emit(event, payload, (res) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(res && typeof res === 'object' ? res : { success: false, code: 'server' });
    });
  });
}
