/** In-memory stand-ins for the Postgres repositories, so service tests are pure unit tests. */
export function makeStores() {
  const state = { users: [], orgs: [], memberships: [], sessions: [] };

  const users = {
    async getUserByEmail(email) {
      return state.users.find(u => u.email === String(email).toLowerCase()) || null;
    },
    async getUserById(id) {
      return state.users.find(u => u.id === id) || null;
    },
    async createUser(u) {
      const row = {
        id: u.id || 'usr_' + (state.users.length + 1),
        disabled: false,
        avatar: null,
        ...u,
        email: u.email.toLowerCase()
      };
      state.users.push(row);
      return row;
    },
    async updateUser(id, patch) {
      const u = state.users.find(x => x.id === id);
      Object.assign(u, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
      return u;
    }
  };

  const orgs = {
    async getDefaultOrg() {
      return state.orgs[0] || null;
    },
    async listMembershipsForUser(userId) {
      return state.memberships
        .filter(m => m.userId === userId)
        .map(m => ({ ...m, orgName: state.orgs.find(o => o.id === m.orgId)?.name }));
    },
    async setMembership(orgId, userId, role) {
      const m = state.memberships.find(x => x.orgId === orgId && x.userId === userId);
      if (m) m.role = role;
      else state.memberships.push({ orgId, userId, role });
    }
  };

  const sessionStore = {
    async insertSession(s) {
      state.sessions.push(s);
    },
    async findLiveSession(id) {
      const s = state.sessions.find(x => x.id === id && x.expiresAt > new Date());
      if (!s) return null;
      const u = state.users.find(x => x.id === s.userId);
      const m = state.memberships.find(x => x.userId === s.userId && x.orgId === s.orgId);
      if (!u || !m || u.disabled) return null;
      return { userId: u.id, email: u.email, name: u.name, avatar: u.avatar, role: m.role, orgId: s.orgId };
    },
    async deleteSession(id) {
      state.sessions = state.sessions.filter(s => s.id !== id);
    },
    async deleteSessionsForUser(userId) {
      state.sessions = state.sessions.filter(s => s.userId !== userId);
    }
  };

  return { state, users, orgs, sessionStore };
}
