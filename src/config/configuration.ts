export default () => ({
  github: {
    api: process.env.GITHUB_API,
    token: process.env.GITHUB_TOKEN,
  },
});

export interface EnvironmentVariables {
  GITHUB_API: string;
  GITHUB_TOKEN: string;
}
import { Injectable, OnModuleInit } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { firstValueFrom } from 'rxjs';

@Injectable()
export class CustomConfigService implements OnModuleInit {
  private config: Record<string, any> = {};

  constructor(private readonly httpService: HttpService) {}

  async onModuleInit() {
    // Fetch config once at startup
    this.config.github = {
      api: process.env.GITHUB_API,
      token: process.env.GITHUB_TOKEN,
    };

    const url = this.config.github.api;
    const { data } = await firstValueFrom(this.httpService.get(url));
    this.config.highScores = data;
  }

  get(key: string): any {
    return this.config[key];
  }
}
