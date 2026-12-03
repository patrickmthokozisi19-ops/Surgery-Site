export const findAllSpecialists = async (practiceId, userSupabase) => {
  const { data, error } = await userSupabase
    .from("specialists")
    .select(`
      id,
      user_id,
      full_name,
      specialty,
      credentials,
      created_at
    `)
    .eq("practice_id", practiceId)
    .order("full_name", { ascending: true });

  if (error) {
    console.error("Could not retrieve specialists:", error);
    throw new Error("Could not retrieve specialists.");
  }

  return data;
};
export const findSpecialistById = async (specialistId, practiceId, userSupabase) => {
  const { data, error } = await userSupabase
    .from("specialists")
    .select(`
      id,
      user_id,
      full_name,
      specialty,
      credentials,
      created_at,
      updated_at
    `)
    .eq("id", specialistId)
    .eq("practice_id", practiceId)
    .maybeSingle();

  if (error) {
    console.error("Could not retrieve specialist:", error);
    throw new Error("Could not retrieve specialist.");
  }

  return data;
};
export const updateSpecialist = async ({
  id,
  practiceId,
  fullName,
  specialty,
  credentials,
  userSupabase
}) => {
  const { data, error } = await userSupabase
    .from("specialists")
    .update({
      full_name: fullName,
      specialty,
      credentials,
      updated_at: new Date().toISOString()
    })
    .eq("id", id)
    .eq("practice_id", practiceId)
    .select(`
      id,
      user_id,
      full_name,
      specialty,
      credentials,
      created_at,
      updated_at
    `)
    .maybeSingle();

  if (error) {
    console.error("Could not update specialist:", error);
    throw new Error("Could not update specialist.");
  }

  return data;
};
// ==========================================================
// CREATE SPECIALIST
// ==========================================================

export const createSpecialist = async ({
  practiceId,
  fullName,
  specialty,
  credentials,
  userSupabase
}) => {
  const { data, error } = await userSupabase
    .from("specialists")
    .insert({
      practice_id: practiceId,
      full_name: fullName,
      specialty,
      credentials
    })
    .select(`
      id,
      user_id,
      full_name,
      specialty,
      credentials,
      created_at,
      updated_at
    `)
    .single();

  if (error) {
    console.error("Could not create specialist:", error);
    throw new Error("Could not register specialist.");
  }

  return data;
};