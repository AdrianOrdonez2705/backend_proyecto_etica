import { describe, it, expect } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { construirMensajeCambioRol } = require("../../services/notificacionCambioRol.service");

const base = {
  nombre: "User",
  apellido_paterno: "One",
  rol_anterior: "estudiante",
  rol_nuevo: "administrador",
  login_id_anterior: "user.one.x.est",
  login_id_nuevo: "user.one.x.adm",
  fecha: "1/1/2026, 10:00:00",
};

describe("construirMensajeCambioRol", () => {
  it("incluye logins, roles y el aviso de que correo y contraseña no cambiaron", () => {
    const { subject, text, html } = construirMensajeCambioRol(base);
    expect(subject).toBe("Tu rol fue actualizado - SixSeven Academy");
    for (const cuerpo of [text, html]) {
      expect(cuerpo).toContain("user.one.x.adm");
      expect(cuerpo).toContain("user.one.x.est");
      expect(cuerpo).toContain("estudiante");
      expect(cuerpo).toContain("administrador");
      expect(cuerpo).toContain("Tu correo electrónico y tu contraseña NO fueron modificados");
    }
    expect(text).toContain("Hola User One,");
    expect(html).toContain("<strong>user.one.x.adm</strong>");
  });

  it("no incluye ninguna contraseña", () => {
    const { text, html } = construirMensajeCambioRol(base);
    expect(text).not.toMatch(/contraseña:\s*\S/i);
    expect(html).not.toMatch(/contraseña:\s*\S/i);
  });

  it("escapa HTML en los valores interpolados", () => {
    const { html } = construirMensajeCambioRol({ ...base, nombre: "<script>alert(1)</script>" });
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });
});
