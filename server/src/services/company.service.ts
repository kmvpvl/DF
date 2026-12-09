import { Role } from '@prisma/client';
import { prisma } from '../lib/prisma.js';
import { GraphQLContext } from '../index.js';
import { authorize } from '../utils/auth.js';

export class CompanyService {
    static async info(ctx: GraphQLContext) {
        return prisma.company.findFirst({
            where: {
                id: ctx.companyId,
                blocked: false,
            },
            include: {
                locations: {
                    where: {
                        blocked: false
                    }
                },
            },
        });
    }
    static async locationManagers(ctx: GraphQLContext) {
        const users = await prisma.userLocationRoles.findMany({
            where: {
                AND: [
                    { locationId: ctx.locationId },
                    {
                        OR: [
                            { role: Role.MANAGER },
                            { role: Role.ADMIN },
                            { role: Role.SUPERVISOR },
                        ],
                    },
                ],
            },
            include: {
                user: true,
            },
        });
        return users;
    }

    static async locationStaff(ctx: GraphQLContext) {
        return await prisma.userLocationRoles.findMany({
            where: {
                locationId: ctx.locationId,
                role: {
                    in: [
                        Role.EMPLOYEE,
                        Role.MANAGER,
                        Role.SUPERVISOR,
                        Role.ADMIN,
                    ],
                },
            },
            include: { user: true },
        });
    }

    static async companyManagers(ctx: GraphQLContext) {
        const users = await prisma.userCompanyRoles.findMany({
            where: {
                AND: [
                    { companyId: ctx.companyId },
                    {
                        OR: [
                            { role: Role.MANAGER },
                            { role: Role.ADMIN },
                            { role: Role.SUPERVISOR },
                        ],
                    },
                ],
            },
            include: {
                user: true,
            },
        });
        return users;
    }

    static async blockLocation(ctx: GraphQLContext, block: boolean = true) {
        authorize(ctx, Role.MANAGER);
        await prisma.location.update({
            where: {id: ctx.locationId},
            data: {
                blocked: block
            }
        });
        return await this.info(ctx);
    }
}
