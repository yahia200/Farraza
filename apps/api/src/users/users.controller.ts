import { Controller, Get, Post, Body, Patch, Param, Delete } from '@nestjs/common';
import { UsersService } from './users.service.js';
import { CurrentUser } from '@nestjs/authentication';
import type { User } from './user.js';
import { Can } from '@nestjs/authorization';

@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @Can.Anyone()
  findMe(@CurrentUser() user: User) {
    return user;
  }
}
