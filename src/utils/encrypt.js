const bcrypt = require("bcrypt");

const SALT_ROUNDS = 10;

class EncryptUtils {
  static async hashPassword(password) {
    try {
      if (!password) {
        throw new Error("La contraseña es requerida");
      }

      const hash = await bcrypt.hash(password, SALT_ROUNDS);
      return hash;
    } catch (error) {
      console.error("Error al hashear contraseña:", error);
      throw new Error("Error al procesar la contraseña");
    }
  }

  static async comparePassword(password, hash) {
    try {
      if (!password || !hash) {
        return false;
      }

      const coincide = await bcrypt.compare(password, hash);
      return coincide;
    } catch (error) {
      console.error("Error al comparar contraseñas:", error);
      return false;
    }
  }

  static validarFortalezaPassword(password) {
    const errores = [];

    if (!password) {
      errores.push("La contraseña es requerida");
      return { valida: false, errores };
    }

    if (password.length < 14) {
      errores.push("La contraseña debe tener al menos 14 caracteres");
    }

    if (!/[A-Z]/.test(password)) {
      errores.push("La contraseña debe contener al menos una letra mayúscula");
    }

    if (!/[a-z]/.test(password)) {
      errores.push("La contraseña debe contener al menos una letra minúscula");
    }

    if (!/[0-9]/.test(password)) {
      errores.push("La contraseña debe contener al menos un número");
    }

    if (!/[!@#$%^&*]/.test(password)) {
      errores.push(
        "La contraseña debe contener al menos un carácter especial (!@#$%^&*)",
      );
    }

    return {
      valida: errores.length === 0,
      errores,
    };
  }
}

module.exports = EncryptUtils;
