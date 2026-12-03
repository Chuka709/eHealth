/** UX audit #15: the pages of one scan go as one upload, in order. */
const mockSent: { url: string; body: FormData }[] = [];
jest.mock("@/lib/api", () => ({
  api: {},
  authFetch: jest.fn(async (url: string, init: { body: FormData }) => {
    mockSent.push({ url, body: init.body });
    return new Response(null, { status: 201 });
  }),
}));
jest.mock("expo-file-system", () => ({
  // expo-file-system's File is a Blob (SDK 58): its path as the content here
  File: class extends Blob {
    uri: string;
    constructor(uri: string) {
      super([uri]);
      this.uri = uri;
    }
  },
  Directory: class {},
  Paths: { cache: { uri: "file:///cache" }, document: { uri: "file:///files" } },
}));
jest.mock("react-native-document-scanner-plugin", () => ({ scanDocument: jest.fn() }));

import { sendUpload } from "./use-uploads";

const names = (body: FormData, field: string) =>
  body.getAll(field).map((part) => (part as File).name);

beforeEach(() => {
  mockSent.length = 0;
});

test("a scan's pages are sent as 'page' fields, in order, with the upload's id", async () => {
  await sendUpload({
    id: "00000000-0000-4000-8000-000000000009",
    patientId: "00000000-0000-4000-8000-0000000000aa",
    uri: "file:///q/a-1.jpg",
    pages: ["file:///q/a-1.jpg", "file:///q/a-2.jpg", "file:///q/a-3.jpg"],
    mime: "image/jpeg",
    createdAt: 0,
  });
  const [{ url, body }] = mockSent;
  expect(url).toMatch(/\/patients\/00000000-0000-4000-8000-0000000000aa\/documents$/);
  expect(body.getAll("file")).toEqual([]);
  expect(names(body, "page")).toEqual(["page-1.jpg", "page-2.jpg", "page-3.jpg"]);
  // in order: each part carries its own page
  expect(await Promise.all(body.getAll("page").map((p) => (p as File).text()))).toEqual([
    "file:///q/a-1.jpg",
    "file:///q/a-2.jpg",
    "file:///q/a-3.jpg",
  ]);
  expect(body.get("client_id")).toBe("00000000-0000-4000-8000-000000000009");
});

test("a single file is still sent as 'file'", async () => {
  await sendUpload({
    id: "00000000-0000-4000-8000-000000000010",
    patientId: "00000000-0000-4000-8000-0000000000aa",
    uri: "file:///q/b.pdf",
    mime: "application/pdf",
    createdAt: 0,
  });
  expect(mockSent[0].body.getAll("page")).toEqual([]);
  expect(names(mockSent[0].body, "file")).toEqual(["upload.pdf"]);
});
