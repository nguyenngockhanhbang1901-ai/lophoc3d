// The standby copy of the site (on Vercel, with a database of its own). On Lovable this is false and
// everything that looks at it stays away.
export const isStandby = () => import.meta.env["VITE_WEB_DU_PHONG"] === "1";
export const STANDBY = isStandby();
export const NOT_STANDBY = "Chức năng này chỉ có ở web dự phòng.";
