import { RequirementCatalogService } from '../services/requirement-catalog.service.js';


/** The catalog of a chosen platform, so a spec never depends on the machine that runs it. */
export class StubRequirementCatalog extends RequirementCatalogService {
  constructor(private readonly current: NodeJS.Platform) {
    super();
  }

  override platform(): NodeJS.Platform {
    return this.current;
  }
}
