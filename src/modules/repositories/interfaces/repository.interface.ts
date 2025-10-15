export interface Repository {
  name: string;
  fullName: string;
  owner: string;
  description: string | null;
  stars: number;
  forks: number;
  watchers: number;
  openIssues: number;
  language: string | null;
  createdAt: Date;
  updatedAt: Date;
  url: string;
  homepage: string | null;
  score: number;
}

export interface RepositorySearchCriteria {
  createdAfter: Date;
  language?: string;
  limit?: number;
  sort?: 'stars' | 'forks' | 'updated';
}

export interface ScoredRepository extends Repository {
  scoreBreakdown: {
    starScore: number;
    forkScore: number;
    recencyScore: number;
  };
}
