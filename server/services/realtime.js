let ioInstance = null;

export function attachSocketServer(io) {
  ioInstance = io;
}

export function emitStaffEvent(event, payload) {
  if (!ioInstance) return;
  ioInstance.to('staff').emit(event, payload);
}

export function emitCustomerOrderEvent(customerId, event, payload) {
  if (!ioInstance || !customerId) return;
  ioInstance.to(`customer:${customerId}`).emit(event, payload);
}

export function emitPublicMenuUpdate(payload = {}) {
  if (!ioInstance) return;
  ioInstance.emit('menu:updated', { ...payload, timestamp: Date.now() });
}
