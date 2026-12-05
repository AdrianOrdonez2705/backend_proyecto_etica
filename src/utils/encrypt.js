const bcrypt = require("bcrypt");

const SALT_ROUNDS = 12;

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

  static obtenerRondas(hash) {
    try {
      return bcrypt.getRounds(hash);
    } catch (error) {
      return 0;
    }
  }

}

module.exports = EncryptUtils;
module.exports.SALT_ROUNDS = SALT_ROUNDS;
