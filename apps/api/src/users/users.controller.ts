import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { User } from './user.js';
import { Can } from '@nestjs/authorization';

@Controller('users')
export class UsersController {
  @Get('me')
  @Can.Anyone()
  findMe(@CurrentUser() user: User) {
    return user;
  }
}
