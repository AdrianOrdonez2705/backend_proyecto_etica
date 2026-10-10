const { createClient } = require("@supabase/supabase-js");

require("dotenv").config();

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    "Faltan las credenciales de Supabase. Verifica tu archivo .env",
  );
}

const supabase = createClient(supabaseUrl, supabaseAnonKey);

module.exports = supabase;
