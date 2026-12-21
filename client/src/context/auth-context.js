import { createContext } from 'react';

/** Holds { user, status, notice, login, register, logout }. Provided by AuthProvider. */
export const AuthContext = createContext(null);
