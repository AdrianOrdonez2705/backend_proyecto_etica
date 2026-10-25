import {
  describe,
  it,
  expect,
  vi,
  beforeAll,
  afterAll,
  beforeEach,
  afterEach,
} from "vitest";

let servicio;
let envPrevio;

beforeAll(async () => {
  envPrevio = {
    url: process.env.SUPABASE_URL,
    key: process.env.SUPABASE_ANON_KEY,
  };

  process.env.SUPABASE_URL = "http://localhost:54321";
  process.env.SUPABASE_ANON_KEY = "clave-de-prueba";

  const modulo = await import("../../services/seguridad.service.js");
  servicio = modulo.default;
});

afterAll(() => {
  if (envPrevio.url === undefined) delete process.env.SUPABASE_URL;
  else process.env.SUPABASE_URL = envPrevio.url;

  if (envPrevio.key === undefined) delete process.env.SUPABASE_ANON_KEY;
  else process.env.SUPABASE_ANON_KEY = envPrevio.key;
});

describe("services/seguridad - constantes", () => {
  it("expone los límites de configuración", () => {
    expect(servicio.DIAS_MIN).toBe(1);
    expect(servicio.DIAS_MAX).toBe(365);
    expect(servicio.HISTORIAL_MIN).toBe(0);
    expect(servicio.HISTORIAL_MAX).toBe(10);
    expect(servicio.MS_DIA).toBe(24 * 60 * 60 * 1000);
  });
});

describe("services/seguridad - validarConfiguracion", () => {
  it("acepta una configuración válida", () => {
    expect(
      servicio.validarConfiguracion({
        dias_vida_contrasenia: 30,
        historial_contrasenias: 3,
      }),
    ).toEqual({
      valida: true,
      errores: [],
      valores: { dias: 30, historial: 3 },
    });
  });

  it("acepta enteros enviados como texto", () => {
    expect(
      servicio.validarConfiguracion({
        dias_vida_contrasenia: "90",
        historial_contrasenias: " 0 ",
      }),
    ).toEqual({
      valida: true,
      errores: [],
      valores: { dias: 90, historial: 0 },
    });
  });

  it("acepta los límites permitidos", () => {
    expect(
      servicio.validarConfiguracion({
        dias_vida_contrasenia: 1,
        historial_contrasenias: 10,
      }).valida,
    ).toBe(true);

    expect(
      servicio.validarConfiguracion({
        dias_vida_contrasenia: 365,
        historial_contrasenias: 0,
      }).valida,
    ).toBe(true);
  });

  it("rechaza valores fuera de rango", () => {
    expect(
      servicio.validarConfiguracion({
        dias_vida_contrasenia: 0,
        historial_contrasenias: 11,
      }),
    ).toEqual({
      valida: false,
      errores: [
        "Los días de vigencia deben ser un entero entre 1 y 365",
        "El historial debe ser un entero entre 0 y 10",
      ],
      valores: { dias: 0, historial: 11 },
    });

    expect(
      servicio.validarConfiguracion({
        dias_vida_contrasenia: 366,
        historial_contrasenias: -1,
      }).valida,
    ).toBe(false);
  });

  it("rechaza valores que no son enteros", () => {
    for (const valor of [1.5, true, false, [], {}, "", "   ", "abc"]) {
      expect(
        servicio.validarConfiguracion({
          dias_vida_contrasenia: valor,
          historial_contrasenias: valor,
        }).valida,
      ).toBe(false);
    }
  });

  it("maneja entradas nulas o ausentes", () => {
    const esperado = {
      valida: false,
      errores: [
        "Los días de vigencia deben ser un entero entre 1 y 365",
        "El historial debe ser un entero entre 0 y 10",
      ],
      valores: { dias: null, historial: null },
    };

    expect(servicio.validarConfiguracion(undefined)).toEqual(esperado);
    expect(servicio.validarConfiguracion(null)).toEqual(esperado);
    expect(servicio.validarConfiguracion("texto")).toEqual(esperado);
  });
});

describe("services/seguridad - estaVencida", () => {
  const AHORA = new Date("2026-06-15T12:00:00.000Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(AHORA);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("considera vencida una contraseña sin fecha o con fecha inválida", () => {
    expect(servicio.estaVencida(null, 30)).toBe(true);
    expect(servicio.estaVencida(undefined, 30)).toBe(true);
    expect(servicio.estaVencida("", 30)).toBe(true);
    expect(servicio.estaVencida("no-es-fecha", 30)).toBe(true);
  });

  it("no considera vencida una contraseña recién cambiada", () => {
    expect(servicio.estaVencida(AHORA.toISOString(), 30)).toBe(false);
  });

  it("considera vencida una contraseña que alcanzó el límite", () => {
    const haceUnDia = new Date(
      AHORA.getTime() - servicio.MS_DIA,
    ).toISOString();

    expect(servicio.estaVencida(haceUnDia, 1)).toBe(true);
  });

  it("respeta la cantidad de días configurada", () => {
    const haceDosDias = new Date(
      AHORA.getTime() - 2 * servicio.MS_DIA,
    ).toISOString();

    expect(servicio.estaVencida(haceDosDias, 1)).toBe(true);
    expect(servicio.estaVencida(haceDosDias, 3)).toBe(false);
  });

  it("considera vencida una contraseña de 30 horas con vigencia de un día", () => {
    const hace30Horas = new Date(
      AHORA.getTime() - 30 * 60 * 60 * 1000,
    ).toISOString();

    expect(servicio.estaVencida(hace30Horas, 1)).toBe(true);
  });
});

describe("services/seguridad - calcularEstado", () => {
  const AHORA = new Date("2026-06-15T12:00:00.000Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(AHORA);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("calcula días transcurridos, restantes y fecha de vencimiento", () => {
    const fecha = new Date(
      AHORA.getTime() - 3 * servicio.MS_DIA,
    ).toISOString();

    expect(servicio.calcularEstado(fecha, 5)).toEqual({
      contrasenia_actualizada_en: fecha,
      vence_en: new Date(AHORA.getTime() + 2 * servicio.MS_DIA).toISOString(),
      dias_transcurridos: 3,
      dias_restantes: 2,
      vencida: false,
    });
  });

  it("marca como vencida al alcanzar el límite", () => {
    const fecha = new Date(
      AHORA.getTime() - 5 * servicio.MS_DIA,
    ).toISOString();

    const estado = servicio.calcularEstado(fecha, 5);

    expect(estado.dias_transcurridos).toBe(5);
    expect(estado.dias_restantes).toBe(0);
    expect(estado.vencida).toBe(true);
  });

  it("nunca reporta días negativos para fechas futuras", () => {
    const fecha = new Date(AHORA.getTime() + servicio.MS_DIA).toISOString();

    const estado = servicio.calcularEstado(fecha, 5);

    expect(estado.dias_transcurridos).toBe(0);
    expect(estado.dias_restantes).toBe(5);
    expect(estado.vencida).toBe(false);
  });

  it("trata fechas ausentes o inválidas como vencidas", () => {
    const esperado = {
      vence_en: null,
      dias_transcurridos: null,
      dias_restantes: 0,
      vencida: true,
    };

    expect(servicio.calcularEstado(null, 30)).toEqual({
      contrasenia_actualizada_en: null,
      ...esperado,
    });

    expect(servicio.calcularEstado("no-es-fecha", 30)).toEqual({
      contrasenia_actualizada_en: "no-es-fecha",
      ...esperado,
    });
  });
});
