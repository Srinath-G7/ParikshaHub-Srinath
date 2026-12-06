import http from "k6/http";
import { check } from "k6";

export const options = {
  vus: 10,
  duration: "20s",
};

const token = __ENV.TOKEN;
const base = __ENV.BASE_URL || "http://localhost:8080";

export default function () {
  const response = http.get(`${base}/api/results/mine`, {
    headers: { authorization: `Bearer ${token}` },
  });
  check(response, { "status is 200": (result) => result.status === 200 });
}
