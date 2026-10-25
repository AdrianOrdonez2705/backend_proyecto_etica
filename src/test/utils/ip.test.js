import { describe, it, expect } from "vitest";
import ip from "../../utils/ip.js";

describe("utils/ip - obtenerIpCliente", () => {
  it("devuelve req.ip cuando está presente", () => {
    expect(ip.obtenerIpCliente({ ip: "10.0.0.5" })).toBe("10.0.0.5");
  });

  it("quita el prefijo IPv4 mapeado en IPv6", () => {
    expect(ip.obtenerIpCliente({ ip: "::ffff:192.168.1.10" })).toBe(
      "192.168.1.10",
    );
  });

  it("traduce la dirección loopback IPv6 a IPv4", () => {
    expect(ip.obtenerIpCliente({ ip: "::1" })).toBe("127.0.0.1");
  });

  it("usa socket.remoteAddress cuando req.ip no existe", () => {
    expect(
      ip.obtenerIpCliente({ socket: { remoteAddress: "::ffff:172.16.0.2" } }),
    ).toBe("172.16.0.2");
    expect(ip.obtenerIpCliente({ socket: { remoteAddress: "::1" } })).toBe(
      "127.0.0.1",
    );
  });

  it("devuelve 'desconocida' cuando no hay información de IP", () => {
    expect(ip.obtenerIpCliente({})).toBe("desconocida");
    expect(ip.obtenerIpCliente({ ip: "" })).toBe("desconocida");
    expect(ip.obtenerIpCliente({ ip: "", socket: {} })).toBe("desconocida");
  });

  it("prioriza req.ip sobre socket.remoteAddress", () => {
    expect(
      ip.obtenerIpCliente({
        ip: "8.8.8.8",
        socket: { remoteAddress: "1.1.1.1" },
      }),
    ).toBe("8.8.8.8");
  });
});
