function createReadOnlyRunner(pool) {
  return async fn => {
    let client;
    let transactionOpen = false;
    try {
      client = await pool.connect();
      await client.query('BEGIN READ ONLY');
      transactionOpen = true;
      const result = await fn(async (sql, params) => (await client.query(sql, params)).rows);
      await client.query('ROLLBACK');
      transactionOpen = false;
      return result;
    } catch (error) {
      if (client && transactionOpen) {
        try {
          await client.query('ROLLBACK');
        } catch {
          // Preserve the original diagnostic failure.
        }
      }
      throw error;
    } finally {
      client?.release();
    }
  };
}

module.exports = createReadOnlyRunner;
