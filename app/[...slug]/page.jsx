import Home from "../page";

// The workspace keeps its data/auth shell in the client app, while this
// catch-all route makes every entry URL refreshable instead of relying only on
// history.pushState from the dashboard.
export default Home;
