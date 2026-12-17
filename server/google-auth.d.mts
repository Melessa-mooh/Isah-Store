import type { IncomingMessage, ServerResponse } from 'node:http'
export function googleAuth(env: Record<string,string>, register: (profile: {id:string;legalName:string;email:string}) => Promise<string>, database: () => Promise<import("mongodb").Db>): (req: IncomingMessage, res: ServerResponse, next: () => void) => Promise<void>
