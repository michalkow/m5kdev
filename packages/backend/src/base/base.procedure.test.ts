import { ok } from "neverthrow";
import { z } from "zod";
import type { OrganizationActor } from "./base.actor";
import type { ResourceActionGrant } from "./base.grants";
import {
  createPermissionServiceProcedureBuilder,
  createServiceProcedureBuilder,
  type ServiceProcedureAccessEntities,
} from "./base.procedure";
import { BasePermissionService, BaseService } from "./base.service";

const actor: OrganizationActor = {
  userId: "user-1",
  userRole: "member",
  organizationId: "org-1",
  organizationRole: "owner",
  memberId: "member-1",
  teamId: null,
  teamRole: null,
};
const own = { userId: "user-1", memberId: "member-1", ownership: "member" as const };
const other = { ...own, memberId: "member-2" };
const grants: ResourceActionGrant[] = [
  { level: "user", role: "member", access: "own" },
  { level: "organization", role: "owner", access: "all" },
];

function permissionBuilder() {
  return createPermissionServiceProcedureBuilder(new BasePermissionService({}, {}), {
    name: "read",
    steps: [],
  });
}

describe("procedure access sources", () => {
  const rule = { action: "read", ownership: true, grants };

  function readers(entities: ServiceProcedureAccessEntities) {
    const start = permissionBuilder().use<"loaded", ServiceProcedureAccessEntities>(
      "loaded",
      () => entities
    );
    return {
      direct: start.access({ ...rule, entities }),
      resolver: start.access({ ...rule, entities: async () => ok(entities) }),
      step: start.access({ ...rule, entityStep: "loaded" }),
    };
  }

  it.each([
    { kind: "an owned resource", entities: own, expected: own },
    { kind: "a mixed array", entities: [own, other], expected: [own] },
    { kind: "a fully denied array", entities: [other], expected: [] },
    {
      kind: "a page",
      entities: { rows: [own, other], total: 7 },
      expected: { rows: [own], total: 6 },
    },
  ])(
    "applies member ownership to $kind and writes back only to a named step",
    async ({ entities, expected }) => {
      const { direct, resolver, step } = readers(entities);
      for (const builder of [direct, resolver, step]) {
        const read = builder.handle(({ state }) => ({
          access: state.access,
          loaded: state.loaded,
        }));
        expect(await read(undefined, { actor })).toEqual(
          ok({ access: expected, loaded: builder === step ? expected : entities })
        );
      }
    }
  );

  it("denies another member's resource before running any handler", async () => {
    const handle = jest.fn(() => "read");
    for (const builder of Object.values(readers(other))) {
      expect(await builder.handle(handle)(undefined, { actor })).toMatchObject({
        error: { code: "FORBIDDEN" },
      });
    }
    expect(handle).not.toHaveBeenCalled();
    expect(await readers(own).direct.handle(handle)(undefined, { actor })).toEqual(ok("read"));
    expect(handle).toHaveBeenCalledTimes(1);
  });

  it("checks the active membership after resolving the requested organization", async () => {
    const read = permissionBuilder()
      .requireAuth("organization")
      .access({ ...rule, entities: [own, other] })
      .handle(({ ctx, input, state }) => ({
        input,
        organizationId: ctx.actor.organizationId,
        rows: state.access,
      }));
    const memberships = {
      findMemberByUserAndOrganization: async () =>
        ok({ id: "member-2", userId: "user-1", role: "member" }),
    };
    expect(await read({ organizationId: "org-2" }, { actor, memberships })).toEqual(
      ok({ input: {}, organizationId: "org-2", rows: [other] })
    );
    expect(await read({}, { actor })).toEqual(
      ok({ input: {}, organizationId: "org-1", rows: [own] })
    );
  });

  it("skips only lazy entities for an unrestricted grant", async () => {
    const start = permissionBuilder().use("loaded", () => own);
    const unrestricted = { action: "read", grants };
    const resolve = jest.fn(() => own);
    const lazy = start
      .access({ ...unrestricted, entities: resolve })
      .handle(({ state }) => state.access);
    const direct = start
      .access({ ...unrestricted, entities: own })
      .handle(({ state }) => state.access);
    const stored = start
      .access({ ...unrestricted, entityStep: "loaded" })
      .handle(({ state }) => state.access);
    expect(await lazy(undefined, { actor })).toEqual(ok(undefined));
    expect(resolve).not.toHaveBeenCalled();
    expect(await direct(undefined, { actor })).toEqual(ok(own));
    expect(await stored(undefined, { actor })).toEqual(ok(own));

    const restricted = start
      .access({ ...rule, entities: resolve })
      .handle(({ state }) => state.access);
    expect(await restricted(undefined, { actor })).toEqual(ok(own));
    expect(resolve).toHaveBeenCalledTimes(1);
  });
});

describe("immutable procedure branches", () => {
  it("keeps the plain builder free of access and isolates validation and input mapping", async () => {
    const root = createServiceProcedureBuilder(new BaseService(), { name: "plain", steps: [] });
    const parsed = root.input(z.string(), true).use("saved", ({ input }) => input.length);
    const mapped = parsed.mapInput("mapped", ({ input }) => input.toUpperCase());
    expect(mapped).not.toHaveProperty("access");
    const run = mapped.handle(({ input, state }) => [input, state.saved, state.mapped]);
    const sibling = parsed
      .mapInput("mapped", ({ input }) => input.trim())
      .handle(({ input }) => input);
    expect(await run("abc ", {})).toEqual(ok(["ABC ", 4, "ABC "]));
    expect(await sibling("abc ", {})).toEqual(ok("abc"));
    expect(await root.handle(({ input }) => input)(12, {})).toEqual(ok(12));
  });

  it("retains access after every shared step and keeps grants on their own branch", async () => {
    const base = permissionBuilder()
      .input(z.object({}), true)
      .output(z.string().trim(), true)
      .requireAuth()
      .mapInput("query", () => ({ filters: [] }))
      .addContextFilter()
      .addFilters(() => ({ columnId: "status", type: "string", method: "equals", value: "draft" }))
      .addMatch(({ match }) => ({ ...match, memberId: "member-1" }))
      .use("owner", ({ ctx }) => ctx.actor.userId)
      .loadResource("record", ({ state }) => ({ userId: state.owner }));
    const allowed = base.access({ action: "read", grants, entityStep: "record" });
    const denied = base.access({ action: "read", grants: [], entityStep: "record" });
    expect(() => allowed.access({ action: "read" })).toThrow(
      "Duplicate service procedure step name: access"
    );
    const run = allowed.handle(({ input, state }) => {
      expect(input).toEqual({
        filters: [
          { columnId: "userId", type: "string", method: "equals", value: "user-1" },
          { columnId: "status", type: "string", method: "equals", value: "draft" },
        ],
        match: { memberId: "member-1" },
      });
      return ` ${state.access.userId} `;
    });
    expect(await run({ filters: [] }, { actor })).toEqual(ok("user-1"));
    expect(await denied.handle(() => "read")({ filters: [] }, { actor })).toMatchObject({
      error: { code: "FORBIDDEN" },
    });
  });
});
