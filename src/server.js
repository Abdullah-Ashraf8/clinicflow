const app = require("./app");

const PORT = Number(process.env.PORT) || 3000;

app.listen(PORT, () => {
  console.log(`ClinicFlow server listening on http://localhost:${PORT}`);
});
