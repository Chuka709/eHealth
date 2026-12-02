import { parseWebLoginQr } from "./use-web-login";

const CODE = "a".repeat(43);

test("only a LabTrack computer sign-in code is taken (W1)", () => {
  expect(parseWebLoginQr(`labtrack-web-login:${CODE}`)).toBe(CODE);
  expect(parseWebLoginQr(CODE)).toBeNull(); // no prefix
  expect(parseWebLoginQr(`labtrack-web-login:${CODE}x`)).toBeNull(); // not a token's length
  expect(parseWebLoginQr("labtrack://activate#abc")).toBeNull(); // an activation link
  expect(parseWebLoginQr(`https://evil.example/labtrack-web-login:${CODE}`)).toBeNull();
});
