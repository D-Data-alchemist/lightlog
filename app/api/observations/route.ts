import { getObservations, postObservations, type Queryable } from "../../../lib/api.ts";
import { db } from "../../../lib/db.ts";

async function withDatabase(action: (db: Queryable) => Promise<Response>): Promise<Response> {
  try {
    return await action(db());
  } catch (error) {
    console.error(error);
    // The phone keeps its reports until it gets a 2xx, so nothing is lost here.
    return Response.json({ error: "The database is not available." }, { status: 503 });
  }
}

export const POST = (request: Request) => withDatabase((d) => postObservations(request, d));
export const GET = (request: Request) => withDatabase((d) => getObservations(request, d));
